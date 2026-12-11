from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_date
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User
from apps.notifications.models import Notification

from .filters import LeaveFilter
from .models import Leave, LeaveBalance
from .permissions import LeavePermission
from .serializers import (
    LeaveApplySerializer,
    LeaveBalanceAllocateSerializer,
    LeaveBalanceSerializer,
    LeaveSerializer,
)


class LeaveViewSet(viewsets.ModelViewSet):
    permission_classes = [LeavePermission]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = LeaveFilter
    ordering_fields = ["start_date", "applied_on", "status"]

    def get_serializer_class(self):
        if self.action == "create":
            return LeaveApplySerializer
        if self.action == "allocate_balance":
            return LeaveBalanceAllocateSerializer
        return LeaveSerializer

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Leave.objects.none()
        user = self.request.user
        qs = Leave.objects.select_related("employee", "employee__department", "approved_by")
        if user.role not in (User.Role.ADMIN, User.Role.HR):
            qs = qs.filter(employee__user_account=user)

        start_param = self.request.query_params.get("start_date")
        end_param = self.request.query_params.get("end_date")
        if start_param and end_param:
            range_start = parse_date(start_param)
            range_end = parse_date(end_param)
            if range_start and range_end:
                qs = qs.filter(start_date__lte=range_end, end_date__gte=range_start)

        return qs

    def perform_create(self, serializer):
        # Employee is derived server-side, never from the request body —
        # see LeaveApplySerializer's docstring.
        serializer.save(employee=self.request.user.employee)

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        # Re-serialize the created row through the full LeaveSerializer so
        # the response includes employee_code/name etc., matching every
        # other read path — LeaveApplySerializer is write-only-shaped.
        leave = Leave.objects.select_related("employee", "employee__department").get(
            pk=response.data["id"]
        )
        response.data = LeaveSerializer(leave).data
        return response

    def update(self, request, *args, **kwargs):
        leave_pk = self.get_object().pk
        with transaction.atomic():
            leave = Leave.objects.select_for_update().get(pk=leave_pk)
            if leave.status == Leave.Status.APPROVED:
                return Response(
                    {"detail": "Approved leave requests cannot be edited directly."}, status=400
                )
            partial = kwargs.pop("partial", False)
            serializer = self.get_serializer(leave, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        leave_pk = self.get_object().pk
        with transaction.atomic():
            leave = Leave.objects.select_for_update().get(pk=leave_pk)
            if leave.status == Leave.Status.APPROVED:
                return Response(
                    {"detail": "Approved leave requests cannot be deleted directly."}, status=400
                )
            leave.delete()
        return Response(status=204)

    # ------------------------------------------------------------------
    # Employee self-service
    # ------------------------------------------------------------------

    @action(detail=False, methods=["get"])
    def me(self, request):
        qs = self.filter_queryset(self.get_queryset().filter(employee__user_account=request.user))
        page = self.paginate_queryset(qs)
        serializer = self.get_serializer(page if page is not None else qs, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @action(detail=True, methods=["patch"])
    def cancel(self, request, pk=None):
        leave_pk = self.get_object().pk  # has_object_permission already checked ownership
        with transaction.atomic():
            leave = Leave.objects.select_for_update(of=("self",)).select_related(
                "employee", "employee__department", "approved_by"
            ).get(pk=leave_pk)
            if leave.status != Leave.Status.PENDING:
                return Response(
                    {"detail": "Only pending leave requests can be cancelled."}, status=400
                )
            leave.status = Leave.Status.CANCELLED
            leave.save(update_fields=["status"])
        return Response(LeaveSerializer(leave).data)

    # ------------------------------------------------------------------
    # Admin / HR
    # ------------------------------------------------------------------

    @action(detail=True, methods=["patch"])
    def approve(self, request, pk=None):
        # get_object() runs permission checks (ownership/role) against a
        # plain, unlocked read. The actual status-check-then-decrement
        # below is the money-shaped part of this endpoint, so it's
        # re-done inside an atomic block against a row-locked read —
        # without this, two concurrent approvals (either of the same
        # request, or two different pending requests for the same
        # employee/leave_type/year) can both pass the balance check
        # before either commits, letting used_days exceed allocated_days.
        # This is the kind of bug the project's own testing notes call
        # out as "likely and embarrassing" for exactly this reason.
        leave_pk = self.get_object().pk

        with transaction.atomic():
            leave = Leave.objects.select_for_update().select_related("employee").get(pk=leave_pk)
            if leave.status != Leave.Status.PENDING:
                return Response(
                    {"detail": "Only pending leave requests can be approved."}, status=400
                )

            # Unpaid leave doesn't draw down a balance — a real-world payroll
            # convention, not something the design doc spells out explicitly.
            # Flagging it here since it changes what "approve" does for one
            # of the four leave types.
            if leave.leave_type != Leave.LeaveType.UNPAID:
                balance = (
                    LeaveBalance.objects.select_for_update()
                    .filter(
                        employee=leave.employee,
                        leave_type=leave.leave_type,
                        year=leave.start_date.year,
                    )
                    .first()
                )
                remaining = balance.remaining_days if balance is not None else 0
                if balance is None or remaining < leave.days_requested:
                    return Response(
                        {
                            "detail": (
                                f"Insufficient {leave.get_leave_type_display()} leave balance: "
                                f"{remaining} day(s) remaining, "
                                f"{leave.days_requested} requested."
                            )
                        },
                        status=400,
                    )
                # Balance decrements on approval, never on application —
                # per the design doc and the ADR/memory this project is
                # built against.
                balance.used_days += leave.days_requested
                balance.save(update_fields=["used_days"])

            leave.status = Leave.Status.APPROVED
            leave.approved_by = request.user
            leave.decided_on = timezone.now()
            leave.save(update_fields=["status", "approved_by", "decided_on"])

        _notify_employee_of_decision(leave, approved=True)
        return Response(LeaveSerializer(leave).data)

    @action(detail=True, methods=["patch"])
    def reject(self, request, pk=None):
        leave_pk = self.get_object().pk

        with transaction.atomic():
            leave = Leave.objects.select_for_update().select_related("employee").get(pk=leave_pk)
            if leave.status != Leave.Status.PENDING:
                return Response(
                    {"detail": "Only pending leave requests can be rejected."}, status=400
                )

            leave.status = Leave.Status.REJECTED
            leave.approved_by = request.user
            leave.decided_on = timezone.now()
            leave.save(update_fields=["status", "approved_by", "decided_on"])

        _notify_employee_of_decision(leave, approved=False)
        return Response(LeaveSerializer(leave).data)

    @action(detail=False, methods=["get"])
    def balance(self, request):
        user = request.user
        if user.role == User.Role.EMPLOYEE:
            employee_id = user.employee_id
            if employee_id is None:
                return Response({"detail": "No linked employee record."}, status=400)
        else:
            employee_id = request.query_params.get("employee")
            if not employee_id:
                return Response(
                    {"detail": "employee query parameter is required for Admin/HR."}, status=400
                )
            # Query param arrives as a string straight from the URL —
            # unvalidated, it hits the ORM's FK lookup and raises a raw
            # ValueError (500) for anything non-numeric, e.g. ?employee=abc.
            # Caught live during the Phase 5 QA pass.
            try:
                employee_id = int(employee_id)
            except (TypeError, ValueError):
                return Response({"detail": "employee must be a valid integer id."}, status=400)

        qs = LeaveBalance.objects.select_related("employee").filter(employee_id=employee_id)
        year = request.query_params.get("year")
        if year:
            try:
                year_int = int(year)
            except (TypeError, ValueError):
                return Response({"detail": "year must be a valid integer."}, status=400)
            qs = qs.filter(year=year_int)

        return Response(LeaveBalanceSerializer(qs, many=True).data)

    @extend_schema(
        request=LeaveBalanceAllocateSerializer,
        responses=LeaveBalanceSerializer,
    )
    @action(detail=False, methods=["post"], url_path="allocate-balance")
    def allocate_balance(self, request):
        serializer = LeaveBalanceAllocateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        employee = serializer.validated_data["employee"]
        leave_type = serializer.validated_data["leave_type"]
        year = serializer.validated_data["year"]
        allocated_days = serializer.validated_data["allocated_days"]

        with transaction.atomic():
            balance = (
                LeaveBalance.objects.select_for_update()
                .filter(employee=employee, leave_type=leave_type, year=year)
                .first()
            )
            if balance is not None:
                if balance.used_days > allocated_days:
                    return Response(
                        {"detail": "allocated_days cannot be less than already used_days."},
                        status=400,
                    )
                balance.allocated_days = allocated_days
                balance.save(update_fields=["allocated_days"])
            else:
                balance = LeaveBalance.objects.create(
                    employee=employee,
                    leave_type=leave_type,
                    year=year,
                    allocated_days=allocated_days,
                )

        return Response(LeaveBalanceSerializer(balance).data)


def _notify_employee_of_decision(leave, approved):
    recipient = getattr(leave.employee, "user_account", None)
    if recipient is None:
        # Employee row exists but has no linked User account — nothing to
        # notify. Not an error case; e.g. data imported before onboarding.
        return
    verb = "approved" if approved else "rejected"
    notif_type = (
        Notification.NotificationType.LEAVE_APPROVED
        if approved
        else Notification.NotificationType.LEAVE_REJECTED
    )
    Notification.objects.create(
        user=recipient,
        message=(
            f"Your {leave.get_leave_type_display()} leave request "
            f"({leave.start_date} to {leave.end_date}) was {verb}."
        ),
        notification_type=notif_type,
    )
