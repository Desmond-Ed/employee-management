from django.db.models import Count, Q, Sum
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User

from .filters import AttendanceFilter
from .models import Attendance
from .permissions import AttendancePermission
from .serializers import AttendanceSerializer


def get_client_ip(request):
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


class AttendanceViewSet(viewsets.ModelViewSet):
    serializer_class = AttendanceSerializer
    permission_classes = [AttendancePermission]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = AttendanceFilter
    ordering_fields = ["date", "check_in", "working_hours"]

    def get_queryset(self):
        user = self.request.user
        qs = Attendance.objects.select_related("employee", "employee__department")
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        # Employee: only ever their own rows, whether reached via
        # retrieve/{id}/ or (if ever exposed) list — defense in depth to
        # match the pattern used in the employees app, even though `list`
        # is already blocked outright for Employee at the permission layer.
        return qs.filter(employee__user_account=user)

    # ------------------------------------------------------------------
    # Employee self-service
    # ------------------------------------------------------------------

    @action(detail=False, methods=["get"])
    def me(self, request):
        """GET /api/v1/attendance/me/ — the Employee's own attendance
        history. Supports the same date_from/date_to/status filters as
        the admin list."""
        qs = self.filter_queryset(self.get_queryset().filter(employee__user_account=request.user))
        page = self.paginate_queryset(qs)
        serializer = self.get_serializer(page if page is not None else qs, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @action(detail=False, methods=["post"], url_path="check-in")
    def check_in(self, request):
        employee = request.user.employee
        today = timezone.localdate()

        # Explicit, friendly duplicate check ahead of the DB-level
        # unique_together — lets us return a clean 400 instead of an
        # IntegrityError-derived 500/generic error.
        existing = Attendance.objects.filter(employee=employee, date=today).first()
        if existing and existing.check_in:
            return Response({"detail": "Already checked in today."}, status=400)

        attendance = existing or Attendance(employee=employee, date=today)
        attendance.check_in = timezone.localtime().time()
        attendance.status = Attendance.Status.PRESENT
        attendance.location = request.data.get("location") or None
        attendance.ip_address = get_client_ip(request)
        attendance.save()
        return Response(AttendanceSerializer(attendance).data, status=201)

    @action(detail=False, methods=["post"], url_path="check-out")
    def check_out(self, request):
        employee = request.user.employee
        today = timezone.localdate()

        try:
            attendance = Attendance.objects.get(employee=employee, date=today)
        except Attendance.DoesNotExist:
            return Response({"detail": "You haven't checked in today."}, status=400)

        if not attendance.check_in:
            return Response({"detail": "You haven't checked in today."}, status=400)
        if attendance.check_out:
            return Response({"detail": "Already checked out today."}, status=400)

        now_time = timezone.localtime().time()
        if now_time <= attendance.check_in:
            # Guards the same rule as Attendance.clean(), but returns a
            # clean 400 here instead of letting a ValidationError surface
            # from save() as a 500.
            return Response(
                {"detail": "Check-out time must be after check-in time."}, status=400
            )

        attendance.check_out = now_time
        attendance.location = request.data.get("location") or attendance.location
        attendance.save()
        return Response(AttendanceSerializer(attendance).data)

    # ------------------------------------------------------------------
    # Admin / HR
    # ------------------------------------------------------------------

    @action(detail=False, methods=["get"], url_path="report/monthly")
    def monthly_report(self, request):
        """GET /api/v1/attendance/report/monthly/?month=&year=&department=&employee=
        Per-employee totals for the month, built with ORM aggregation
        (one query, not a loop) — this is the part of the design doc
        Section 6 calls out as worth investing in for portfolio purposes.
        """
        now = timezone.localdate()
        month_raw = request.query_params.get("month", now.month)
        year_raw = request.query_params.get("year", now.year)
        if not str(month_raw).isdigit() or not (1 <= int(month_raw) <= 12):
            return Response({"detail": "month must be an integer between 1 and 12."}, status=400)
        if not str(year_raw).isdigit():
            return Response({"detail": "year must be a valid integer."}, status=400)
        month = int(month_raw)
        year = int(year_raw)

        qs = Attendance.objects.filter(date__year=year, date__month=month)

        # department/employee query params hit the ORM's FK lookup
        # directly below — unvalidated non-numeric input raises a raw
        # ValueError (500) rather than a clean 400. Same bug class as
        # month/year above and as apps/leaves/views.py's balance action;
        # caught during the Phase 5 QA pass and fixed system-wide rather
        # than just where it was first found.
        department_id = request.query_params.get("department")
        if department_id:
            if not str(department_id).isdigit():
                return Response({"detail": "department must be a valid integer id."}, status=400)
            qs = qs.filter(employee__department_id=department_id)

        employee_id = request.query_params.get("employee")
        if employee_id:
            if not str(employee_id).isdigit():
                return Response({"detail": "employee must be a valid integer id."}, status=400)
            qs = qs.filter(employee_id=employee_id)

        report = (
            qs.values("employee_id", "employee__employee_code", "employee__name")
            .annotate(
                days_present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
                days_absent=Count("id", filter=Q(status=Attendance.Status.ABSENT)),
                days_half_day=Count("id", filter=Q(status=Attendance.Status.HALF_DAY)),
                days_leave=Count("id", filter=Q(status=Attendance.Status.LEAVE)),
                total_working_hours=Sum("working_hours"),
                total_overtime=Sum("overtime"),
            )
            .order_by("employee__employee_code")
        )

        return Response({"month": month, "year": year, "results": list(report)})
