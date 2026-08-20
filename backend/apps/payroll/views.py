from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User
from apps.employees.models import Employee

from .filters import PayrollFilter
from .models import Payroll, PayrollPeriod
from .payslip import render_payslip_pdf
from .permissions import PayrollPeriodPermission, PayrollPermission
from .serializers import PayrollPeriodCreateSerializer, PayrollPeriodSerializer, PayrollSerializer
from .tasks import notify_period_processed_task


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
        # once generate() has created rows against it, changing the date
        # range out from under those rows would be silently misleading.
        period = self.get_object()
        if period.status != PayrollPeriod.Status.DRAFT:
            return Response(
                {"detail": "Only draft periods can be edited."}, status=400
            )
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        period = self.get_object()
        if period.status != PayrollPeriod.Status.DRAFT:
            return Response(
                {"detail": "Only draft periods (with no generated payroll) can be deleted."},
                status=400,
            )
        return super().destroy(request, *args, **kwargs)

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

            active_employees = Employee.objects.filter(status=Employee.Status.ACTIVE)
            created = 0
            for employee in active_employees:
                _, was_created = Payroll.objects.get_or_create(
                    employee=employee,
                    period=period,
                    defaults={"basic_salary": employee.salary},
                )
                if was_created:
                    created += 1

            if period.status == PayrollPeriod.Status.DRAFT and period.payroll_records.exists():
                # Only advance out of draft if generation actually
                # produced (or found) at least one row. Flipping to
                # "processing" with zero rows would strand the period —
                # process() requires rows to exist, and destroy() only
                # allows deleting drafts, so a zero-row "processing"
                # period would be unrecoverable (can't process, can't
                # delete, generate() alone can never fix it since it's
                # already been tried).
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

        # Async via Celery — see apps/payroll/tasks.py for why this
        # specific fan-out was chosen as the one task converted this
        # phase. CELERY_TASK_ALWAYS_EAGER=True (settings.py default)
        # means .delay() runs synchronously in-process when no real
        # broker/worker is configured, so this works identically in
        # dev/tests and production.
        notify_period_processed_task.delay(period.id)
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
        if getattr(self, "swagger_fake_view", False):
            return Payroll.objects.none()
        user = self.request.user
        qs = Payroll.objects.select_related(
            "employee", "employee__department", "period"
        )
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(employee__user_account=user)

    def destroy(self, request, *args, **kwargs):
        # DestroyModelMixin never touches the serializer, so the
        # processed/paid lock enforced in PayrollSerializer.validate()
        # (create/update only) doesn't cover delete unless checked here
        # explicitly — deleting a locked row is worse than editing one,
        # since it's irreversible and erases the audit trail.
        payroll = self.get_object()
        if payroll.period.status in (
            PayrollPeriod.Status.PROCESSED,
            PayrollPeriod.Status.PAID,
        ):
            return Response(
                {
                    "detail": (
                        f"Cannot delete a payroll row for a period that is "
                        f"already {payroll.period.status}."
                    )
                },
                status=400,
            )
        return super().destroy(request, *args, **kwargs)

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
        filename = (
            f"payslip-{payroll.employee.employee_code}-"
            f"{payroll.period.year}-{payroll.period.month:02d}.pdf"
        )
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'inline; filename="{filename}"'
        return response
