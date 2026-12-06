import re

from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsAdminOrHR
from apps.employees.models import Employee
from apps.leaves.models import Leave

from .services import (
    build_attendance_report,
    build_employees_report,
    build_leaves_report,
    build_payroll_report,
    get_admin_hr_dashboard_summary,
    get_employee_dashboard_summary,
    render_csv_response,
)

_INT_RE = re.compile(r"-?[0-9]+")
_MAX_BIGINT = 9_223_372_036_854_775_807


def _parse_int_param(request, name, *, default=None, min_val=None, max_val=_MAX_BIGINT):
    """Parse and range-check an ASCII integer query parameter, returning (value, error_response)."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return default, None
    if not _INT_RE.fullmatch(raw):
        return None, Response({"detail": f"{name} must be a valid integer."}, status=400)
    value = int(raw)

    if min_val is not None and max_val is not None and not (min_val <= value <= max_val):
        return None, Response(
            {"detail": f"{name} must be between {min_val} and {max_val}."}, status=400
        )
    if min_val is not None and value < min_val:
        return None, Response({"detail": f"{name} must be at least {min_val}."}, status=400)
    if max_val is not None and value > max_val:
        return None, Response({"detail": f"{name} must be at most {max_val}."}, status=400)
    return value, None


def _parse_choice_param(request, name, valid_choices):
    """Validate an optional enum query parameter against allowed choice values."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None, None
    if raw not in valid_choices:
        return None, Response({"detail": f"Invalid {name} value."}, status=400)
    return raw, None


def _report_response(request, filename, headers, rows):
    """Return CSV download when ?export=csv is requested, otherwise JSON payload."""
    if request.query_params.get("export") == "csv":
        return render_csv_response(filename, headers, rows)
    return Response({"count": len(rows), "results": rows})


class DashboardSummaryView(APIView):
    """Role-aware dashboard summary endpoint."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        if request.user.role in (User.Role.ADMIN, User.Role.HR):
            return Response(get_admin_hr_dashboard_summary())
        return Response(get_employee_dashboard_summary(request.user))


class EmployeesReportView(APIView):
    """Org-wide employees report (Admin/HR only) with optional CSV export."""

    permission_classes = [IsAdminOrHR]

    @extend_schema(
        parameters=[
            OpenApiParameter("department", OpenApiTypes.INT, required=False),
            OpenApiParameter("status", OpenApiTypes.STR, required=False),
            OpenApiParameter("export", OpenApiTypes.STR, required=False, enum=["csv"]),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        department_id, err = _parse_int_param(request, "department", min_val=1)
        if err is not None:
            return err
        status_val, err = _parse_choice_param(request, "status", Employee.Status.values)
        if err is not None:
            return err

        headers, rows = build_employees_report(department_id=department_id, status=status_val)
        return _report_response(request, "employees-report.csv", headers, rows)


class AttendanceReportView(APIView):
    """Monthly attendance summary report (Admin/HR only) with optional CSV export."""

    permission_classes = [IsAdminOrHR]

    @extend_schema(
        parameters=[
            OpenApiParameter("month", OpenApiTypes.INT, required=False),
            OpenApiParameter("year", OpenApiTypes.INT, required=False),
            OpenApiParameter("department", OpenApiTypes.INT, required=False),
            OpenApiParameter("export", OpenApiTypes.STR, required=False, enum=["csv"]),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        today = timezone.localdate()
        month, err = _parse_int_param(request, "month", default=today.month, min_val=1, max_val=12)
        if err is not None:
            return err
        year, err = _parse_int_param(request, "year", default=today.year, min_val=1, max_val=9999)
        if err is not None:
            return err
        department_id, err = _parse_int_param(request, "department", min_val=1)
        if err is not None:
            return err

        headers, rows = build_attendance_report(
            month=month, year=year, department_id=department_id
        )
        return _report_response(request, f"attendance-report-{year}-{month:02d}.csv", headers, rows)


class LeavesReportView(APIView):
    """Org-wide leaves report (Admin/HR only) with optional CSV export."""

    permission_classes = [IsAdminOrHR]

    @extend_schema(
        parameters=[
            OpenApiParameter("year", OpenApiTypes.INT, required=False),
            OpenApiParameter("status", OpenApiTypes.STR, required=False),
            OpenApiParameter("leave_type", OpenApiTypes.STR, required=False),
            OpenApiParameter("export", OpenApiTypes.STR, required=False, enum=["csv"]),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        year, err = _parse_int_param(request, "year", min_val=1, max_val=9999)
        if err is not None:
            return err
        status_val, err = _parse_choice_param(request, "status", Leave.Status.values)
        if err is not None:
            return err
        leave_type, err = _parse_choice_param(request, "leave_type", Leave.LeaveType.values)
        if err is not None:
            return err

        headers, rows = build_leaves_report(year=year, status=status_val, leave_type=leave_type)
        return _report_response(request, "leaves-report.csv", headers, rows)


class PayrollReportView(APIView):
    """Org-wide payroll report (Admin/HR only) with computed net_salary and CSV export."""

    permission_classes = [IsAdminOrHR]

    @extend_schema(
        parameters=[
            OpenApiParameter("period", OpenApiTypes.INT, required=False),
            OpenApiParameter("year", OpenApiTypes.INT, required=False),
            OpenApiParameter("month", OpenApiTypes.INT, required=False),
            OpenApiParameter("export", OpenApiTypes.STR, required=False, enum=["csv"]),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        period_id, err = _parse_int_param(request, "period", min_val=1)
        if err is not None:
            return err
        year, err = _parse_int_param(request, "year", min_val=1, max_val=9999)
        if err is not None:
            return err
        month, err = _parse_int_param(request, "month", min_val=1, max_val=12)
        if err is not None:
            return err

        headers, rows = build_payroll_report(period_id=period_id, year=year, month=month)
        return _report_response(request, "payroll-report.csv", headers, rows)
