from datetime import date
from decimal import Decimal

from django.db.models import Count, DecimalField, Q, Sum
from django.db.models.functions import Coalesce
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.employees.models import Employee
from apps.leaves.models import Leave
from apps.payroll.models import Payroll

from .csv_export import render_csv
from .permissions import ReportsPermission

TWO_PLACES = Decimal("0.01")


class EmployeeReportView(APIView):
    """Headcount by department, split by active/inactive.

    CSV export uses ?export=csv, not ?format=csv — the design doc says
    '?format=csv', but DRF reserves the `format` query param itself
    (URL_FORMAT_OVERRIDE) for its own content-negotiation pipeline: a
    request for a format DRF doesn't have a renderer registered for
    gets intercepted and rejected in APIView.initial(), before this
    view's get() body ever runs — confirmed by reproduction (a
    ?format=csv request never reached this method at all). ?export=csv
    is a deliberate, documented deviation from the doc's literal
    wording to avoid that collision, not an oversight.
    """

    permission_classes = [ReportsPermission]

    def get(self, request):
        qs = (
            Employee.objects.values("department__id", "department__name")
            .annotate(
                active_count=Count("id", filter=Q(status=Employee.Status.ACTIVE)),
                inactive_count=Count("id", filter=Q(status=Employee.Status.INACTIVE)),
                total=Count("id"),
            )
            .order_by("department__name")
        )

        rows = [
            {
                "department": row["department__name"] or "Unassigned",
                "active": row["active_count"],
                "inactive": row["inactive_count"],
                "total": row["total"],
            }
            for row in qs
        ]

        if request.query_params.get("export") == "csv":
            return render_csv(
                "employee-report.csv", ["department", "active", "inactive", "total"], rows
            )
        return Response({"results": rows})


class LeaveReportView(APIView):
    """Leave counts by type and status, optionally filtered by
    department and a date range on start_date. Query-param values are
    validated explicitly rather than passed straight into the ORM —
    same non-numeric/malformed-input discipline as every other filtered
    endpoint in this project (see the Phase 5 QA notes)."""

    permission_classes = [ReportsPermission]

    def get(self, request):
        qs = Leave.objects.all()

        department = request.query_params.get("department")
        if department:
            if not department.isdigit():
                return Response({"detail": "department must be a numeric ID."}, status=400)
            qs = qs.filter(employee__department_id=department)

        date_from = request.query_params.get("date_from")
        if date_from:
            parsed = _parse_date(date_from)
            if parsed is None:
                return Response({"detail": "date_from must be YYYY-MM-DD."}, status=400)
            qs = qs.filter(start_date__gte=parsed)

        date_to = request.query_params.get("date_to")
        if date_to:
            parsed = _parse_date(date_to)
            if parsed is None:
                return Response({"detail": "date_to must be YYYY-MM-DD."}, status=400)
            qs = qs.filter(start_date__lte=parsed)

        grouped = (
            qs.values("leave_type", "status")
            .annotate(count=Count("id"))
            .order_by("leave_type", "status")
        )
        rows = [
            {"leave_type": row["leave_type"], "status": row["status"], "count": row["count"]}
            for row in grouped
        ]

        if request.query_params.get("export") == "csv":
            return render_csv("leave-report.csv", ["leave_type", "status", "count"], rows)
        return Response({"results": rows})


class PayrollReportView(APIView):
    """Payroll totals (gross, deductions, net) by department, optionally
    filtered to one period (?year=&month=).

    net_salary/gross_salary are Python properties on Payroll, not
    stored columns (see ADR 0002) — so they can't be summed directly via
    .annotate(Sum('net_salary')). This resolves the exact limitation
    ADR 0002 flagged as a known consequence: the same gross/net
    expression is reconstructed here with F-expressions instead of
    fetching every row and summing in Python, which would defeat the
    point of using the ORM for a report at all.
    """

    permission_classes = [ReportsPermission]

    def get(self, request):
        qs = Payroll.objects.all()

        for param, field in (("year", "period__year"), ("month", "period__month")):
            value = request.query_params.get(param)
            if value:
                if not value.isdigit():
                    return Response({"detail": f"{param} must be numeric."}, status=400)
                qs = qs.filter(**{field: value})

        decimal_field = DecimalField(max_digits=14, decimal_places=2)
        # Same gross/deductions/net formula as Payroll.gross_salary /
        # total_deductions / net_salary, rebuilt as Sum() aggregates so
        # the DB does the arithmetic once per department rather than
        # fetching every row and summing in Python.
        grouped = (
            qs.values("employee__department__id", "employee__department__name")
            .annotate(
                gross=Coalesce(
                    Sum("basic_salary")
                    + Sum("housing_allowance")
                    + Sum("transport_allowance")
                    + Sum("medical_allowance")
                    + Sum("bonus")
                    + Sum("overtime_pay"),
                    0,
                    output_field=decimal_field,
                ),
                deductions=Coalesce(
                    Sum("tax") + Sum("pension") + Sum("other_deductions"),
                    0,
                    output_field=decimal_field,
                ),
                row_count=Count("id"),
            )
            .order_by("employee__department__name")
        )

        rows = []
        for row in grouped:
            # Explicit Decimal quantization rather than trusting the DB
            # to format Sum() output to 2 places: SQLite (used in local
            # dev/tests, per settings.py) doesn't enforce
            # DecimalField(decimal_places=2) precision the way Postgres
            # (production) does, so relying on the DB's own formatting
            # here would make this report's output backend-dependent.
            gross = Decimal(row["gross"] or 0).quantize(TWO_PLACES)
            deductions = Decimal(row["deductions"] or 0).quantize(TWO_PLACES)
            rows.append(
                {
                    "department": row["employee__department__name"] or "Unassigned",
                    "employee_count": row["row_count"],
                    "gross_total": str(gross),
                    "deductions_total": str(deductions),
                    "net_total": str(gross - deductions),
                }
            )

        if request.query_params.get("export") == "csv":
            return render_csv(
                "payroll-report.csv",
                ["department", "employee_count", "gross_total", "deductions_total", "net_total"],
                rows,
            )
        return Response({"results": rows})


def _parse_date(value):
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None
