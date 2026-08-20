from django.db import transaction
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User
from apps.notifications.models import Notification

from .filters import LeaveFilter
from .models import Leave, LeaveBalance
from .permissions import LeavePermission
from .serializers import LeaveApplySerializer, LeaveBalanceSerializer, LeaveSerializer


class LeaveViewSet(viewsets.ModelViewSet):
    permission_classes = [LeavePermission]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = LeaveFilter
    ordering_fields = ["start_date", "applied_on", "status"]

    def get_serializer_class(self):
        if self.action == "create":
            return LeaveApplySerializer
        return LeaveSerializer

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            # drf-spectacular introspects get_queryset() with an
            # AnonymousUser during schema generation — user.role would
            # raise on that. Not a real request, so an empty queryset
            # is the correct short-circuit (see Phase 8 notes).
            return Leave.objects.none()
        user = self.request.user
        qs = Leave.objects.select_related("employee", "employee__department", "approved_by")
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(employee__user_account=user)

    def update(self, request, *args, **kwargs):
        # QA finding: an approved Leave has already decremented a
        # LeaveBalance (used_days), computed from days_requested which
        # is derived live from start_date/end_date, not stored. The
        # generic Admin-only edit path (for corrections outside
        # apply/approve/reject/cancel) could silently desync the two —
        # e.g. changing the dates after approval doesn't touch the
        # balance that was already decremented against the old dates.
        # Blocked here, same "lock once it has downstream effects"
        # pattern as payroll's processed/paid periods.
        leave = self.get_object()
        if leave.status == Leave.Status.APPROVED:
            return Response(
                {
                    "detail": (
                        "Cannot edit an approved leave request — its balance impact "
                        "is already recorded. Reject a new correction request instead "
                        "of editing this one."
                    )
                },
                status=400,
            )
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        # Same reasoning as update() above, but worse: deleting the
        # Leave row entirely erases the record of *why* used_days was
        # decremented, with no way to reconstruct it afterward.
        leave = self.get_object()
        if leave.status == Leave.Status.APPROVED:
            return Response(
                {
                    "detail": (
                        "Cannot delete an approved leave request — its balance impact "
                        "is already recorded and would be left stranded."
                    )
                },
                status=400,
            )
        return super().destroy(request, *args, **kwargs)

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
        leave = self.get_object()  # has_object_permission already checked ownership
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
                balance, _ = LeaveBalance.objects.select_for_update().get_or_create(
                    employee=leave.employee,
                    leave_type=leave.leave_type,
                    year=leave.start_date.year,
                    defaults={"allocated_days": 0, "used_days": 0},
                )
                if balance.remaining_days < leave.days_requested:
                    return Response(
                        {
                            "detail": (
                                f"Insufficient {leave.get_leave_type_display()} leave balance: "
                                f"{balance.remaining_days} day(s) remaining, "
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
            if not str(employee_id).isdigit():
                return Response({"detail": "employee must be a valid integer id."}, status=400)

        qs = LeaveBalance.objects.filter(employee_id=employee_id)
        year = request.query_params.get("year")
        if year:
            if not str(year).isdigit():
                return Response({"detail": "year must be a valid integer."}, status=400)
            qs = qs.filter(year=year)

        return Response(LeaveBalanceSerializer(qs, many=True).data)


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
