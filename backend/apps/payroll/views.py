import re

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User
from apps.employees.models import Employee
from apps.notifications.models import Notification

from .filters import PayrollFilter
from .models import Payroll, PayrollPeriod
from .payslip import render_payslip_pdf
from .permissions import PayrollPeriodPermission, PayrollPermission
from .serializers import PayrollPeriodCreateSerializer, PayrollPeriodSerializer, PayrollSerializer


class PayrollPeriodViewSet(viewsets.ModelViewSet):
    permission_classes = [PayrollPeriodPermission]
    queryset = PayrollPeriod.objects.select_related("processed_by")
    ordering = ["-year", "-month"]

    def get_serializer_class(self):
        if self.action == "create":
            return PayrollPeriodCreateSerializer
        return PayrollPeriodSerializer

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        period = PayrollPeriod.objects.get(pk=response.data["id"])
        response.data = PayrollPeriodSerializer(period).data
        return response

    def update(self, request, *args, **kwargs):
        # Period metadata (dates) is only editable while still a draft —
        # locked with select_for_update() so it can't race with generate().
        period_pk = self.get_object().pk
        with transaction.atomic():
            period = PayrollPeriod.objects.select_for_update().get(pk=period_pk)
            if period.status != PayrollPeriod.Status.DRAFT:
                return Response(
                    {"detail": "Only draft periods can be edited."}, status=400
                )
            partial = kwargs.pop("partial", False)
            serializer = self.get_serializer(period, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        period_pk = self.get_object().pk
        with transaction.atomic():
            period = PayrollPeriod.objects.select_for_update().get(pk=period_pk)
            if period.status != PayrollPeriod.Status.DRAFT:
                return Response(
                    {"detail": "Only draft periods (with no generated payroll) can be deleted."},
                    status=400,
                )
            period.delete()
        return Response(status=204)

    # ------------------------------------------------------------------
    # Workflow transitions: draft -> processing -> processed -> paid
    # ------------------------------------------------------------------

    @action(detail=True, methods=["post"])
    def generate(self, request, pk=None):
        """Batch-create Payroll rows for every active employee that
        doesn't already have one for this period. Idempotent and safe to
        re-run while still draft/processing (e.g. a new employee joined
        mid-cycle) — existing rows are never touched or duplicated.

        Locked with select_for_update() on the period row so two
        concurrent generate calls can't both observe "no rows yet" and
        race to create duplicates — get_or_create's own unique_together
        constraint is a backstop, but the lock avoids relying on that
        alone (same defense-in-depth pattern as the Leave approval race
        fix).
        """
        period_pk = self.get_object().pk

        with transaction.atomic():
            period = PayrollPeriod.objects.select_for_update().get(pk=period_pk)

            if period.status in (PayrollPeriod.Status.PROCESSED, PayrollPeriod.Status.PAID):
                return Response(
                    {"detail": f"Cannot generate payroll for a period that is {period.status}."},
                    status=400,
                )

            active_employees = list(Employee.objects.filter(status=Employee.Status.ACTIVE))
            if not active_employees and not period.payroll_records.exists():
                return Response(
                    {"detail": "No active employees exist to generate payroll for."},
                    status=400,
                )
            created = 0
            for employee in active_employees:
                _, was_created = Payroll.objects.get_or_create(
                    employee=employee,
                    period=period,
                    defaults={"basic_salary": employee.salary},
                )
                if was_created:
                    created += 1

            if period.status == PayrollPeriod.Status.DRAFT:
                period.status = PayrollPeriod.Status.PROCESSING
                period.save(update_fields=["status"])

        return Response(
            {
                "period": PayrollPeriodSerializer(period).data,
                "rows_created": created,
                "total_rows": period.payroll_records.count(),
            }
        )

    @action(detail=True, methods=["post"])
    def process(self, request, pk=None):
        """processing -> processed. Locks the period's Payroll rows
        against further amount edits (enforced in PayrollSerializer.
        validate()) and records who/when. Requires generate() to have
        run first — a period with zero rows can't be meaningfully
        "processed"."""
        period_pk = self.get_object().pk

        with transaction.atomic():
            period = PayrollPeriod.objects.select_for_update().get(pk=period_pk)

            if period.status != PayrollPeriod.Status.PROCESSING:
                return Response(
                    {
                        "detail": (
                            "Only a period in 'processing' (i.e. already generated) "
                            "can be processed."
                        )
                    },
                    status=400,
                )
            if not period.payroll_records.exists():
                return Response(
                    {"detail": "No payroll rows exist for this period. Run generate first."},
                    status=400,
                )

            period.status = PayrollPeriod.Status.PROCESSED
            period.processed_by = request.user
            period.processed_at = timezone.now()
            period.save(update_fields=["status", "processed_by", "processed_at"])

        _notify_period_processed(period)
        return Response(PayrollPeriodSerializer(period).data)

    @action(detail=True, methods=["post"], url_path="mark-paid")
    def mark_paid(self, request, pk=None):
        """processed -> paid. Terminal state."""
        period_pk = self.get_object().pk

        with transaction.atomic():
            period = PayrollPeriod.objects.select_for_update().get(pk=period_pk)
            if period.status != PayrollPeriod.Status.PROCESSED:
                return Response(
                    {"detail": "Only a processed period can be marked paid."}, status=400
                )
            period.status = PayrollPeriod.Status.PAID
            period.save(update_fields=["status"])

        return Response(PayrollPeriodSerializer(period).data)


class PayrollViewSet(viewsets.ModelViewSet):
    permission_classes = [PayrollPermission]
    serializer_class = PayrollSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = PayrollFilter
    ordering_fields = ["generated_on", "period__year", "period__month"]

    def get_queryset(self):
        user = self.request.user
        qs = Payroll.objects.select_related(
            "employee", "employee__department", "period"
        )
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(
            employee__user_account=user,
            period__status__in=(PayrollPeriod.Status.PROCESSED, PayrollPeriod.Status.PAID),
        )

    def create(self, request, *args, **kwargs):
        with transaction.atomic():
            period_id = request.data.get("period")
            if period_id is not None:
                PayrollPeriod.objects.select_for_update().filter(pk=period_id).first()
            return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        payroll_pk = self.get_object().pk
        with transaction.atomic():
            payroll = Payroll.objects.select_related("period").select_for_update().get(pk=payroll_pk)
            PayrollPeriod.objects.select_for_update().get(pk=payroll.period_id)
            partial = kwargs.pop("partial", False)
            serializer = self.get_serializer(payroll, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        payroll_pk = self.get_object().pk
        with transaction.atomic():
            payroll = Payroll.objects.select_related("period").select_for_update().get(pk=payroll_pk)
            period = PayrollPeriod.objects.select_for_update().get(pk=payroll.period_id)
            if period.status in (PayrollPeriod.Status.PROCESSED, PayrollPeriod.Status.PAID):
                return Response(
                    {"detail": f"Cannot delete payroll rows for a period that is already {period.status}."},
                    status=400,
                )
            payroll.delete()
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

    @action(detail=True, methods=["get"])
    def slip(self, request, pk=None):
        # get_object() enforces "own record only" for Employee via
        # has_object_permission (same pattern as retrieve).
        payroll = self.get_object()
        pdf_bytes = render_payslip_pdf(payroll)
        safe_code = re.sub(r"[^A-Za-z0-9._-]", "_", payroll.employee.employee_code)
        filename = (
            f"payslip-{safe_code}-"
            f"{payroll.period.year}-{payroll.period.month:02d}.pdf"
        )
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'inline; filename="{filename}"'
        return response


def _notify_period_processed(period):
    # Event-driven per the design doc's notifications section:
    # "Payroll period processed -> notify affected employees".
    recipients = User.objects.filter(
        employee__payroll_records__period=period, employee__isnull=False
    ).distinct()
    period_label = f"{period.year}-{period.month:02d}"
    Notification.objects.bulk_create(
        [
            Notification(
                user=user,
                message=f"Your payroll for {period_label} has been processed.",
                notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
            )
            for user in recipients
        ]
    )
