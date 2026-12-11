import csv
import io
import re
from datetime import date
from decimal import Decimal

from django.db.models import Avg, Count, Q, Sum
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.utils import timezone

from apps.attendance.models import Attendance
from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod
from apps.performance.models import PerformanceReview

_NEGATIVE_NUMBER_RE = re.compile(r"-\d+(?:\.\d+)?", re.ASCII)
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _format_money(value):
    """Format a Decimal/numeric monetary or hours value to two decimal places."""
    amount = value if value is not None else Decimal("0.00")
    return f"{Decimal(amount):.2f}"


def _format_period_label(period):
    """Format a PayrollPeriod as e.g. 'December 2026', matching PayrollSerializer."""
    return date(period.year, period.month, 1).strftime("%B %Y")


def _sanitize_csv_cell(value):
    """Prevent CSV formula injection while preserving negative numeric literals."""
    if value is None:
        return ""
    text = str(value)
    if text.startswith(_FORMULA_PREFIXES) and not _NEGATIVE_NUMBER_RE.fullmatch(text):
        return f"'{text}"
    return text


def get_admin_hr_dashboard_summary():
    """Return org-wide summary metrics for Admin and HR dashboards."""
    today = timezone.localdate()

    emp_agg = Employee.objects.aggregate(
        total=Count("id"),
        active=Count("id", filter=Q(status=Employee.Status.ACTIVE)),
        inactive=Count("id", filter=Q(status=Employee.Status.INACTIVE)),
    )

    att_agg = Attendance.objects.filter(date=today).aggregate(
        present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
        absent=Count("id", filter=Q(status=Attendance.Status.ABSENT)),
        half_day=Count("id", filter=Q(status=Attendance.Status.HALF_DAY)),
        leave=Count("id", filter=Q(status=Attendance.Status.LEAVE)),
    )

    leave_agg = Leave.objects.aggregate(
        pending=Count("id", filter=Q(status=Leave.Status.PENDING)),
        approved_this_month=Count(
            "id",
            filter=Q(status=Leave.Status.APPROVED)
            & (
                Q(decided_on__year=today.year, decided_on__month=today.month)
                | Q(
                    decided_on__isnull=True,
                    start_date__year=today.year,
                    start_date__month=today.month,
                )
            ),
        ),
    )

    latest_period = (
        PayrollPeriod.objects.filter(
            status__in=[PayrollPeriod.Status.PROCESSED, PayrollPeriod.Status.PAID]
        )
        .order_by("-year", "-month")
        .first()
    )
    if latest_period is not None:
        total_net = sum(
            (row.net_salary for row in latest_period.payroll_records.all()),
            Decimal("0.00"),
        )
        latest_period_data = {
            "id": latest_period.id,
            "label": _format_period_label(latest_period),
            "status": latest_period.status,
        }
    else:
        total_net = Decimal("0.00")
        latest_period_data = None

    perf_agg = PerformanceReview.objects.aggregate(
        total_reviews=Count("id"),
        average_rating=Avg("rating"),
    )
    avg_rating = perf_agg["average_rating"]

    total_active = emp_agg["active"] or 1
    dept_rows = (
        Employee.objects.filter(status=Employee.Status.ACTIVE)
        .values("department_id", "department__name")
        .annotate(count=Count("id"))
        .order_by("-count", "department__name")
    )
    department_headcount = [
        {
            "department_id": row["department_id"] or 0,
            "department_name": row["department__name"] or "Unassigned",
            "count": row["count"],
            "percentage": round((row["count"] / total_active) * 100, 1),
        }
        for row in dept_rows
    ]

    out_today_qs = (
        Leave.objects.select_related("employee")
        .filter(
            status=Leave.Status.APPROVED,
            start_date__lte=today,
            end_date__gte=today,
        )
        .order_by("end_date", "employee__name")
    )
    who_is_out_today = [
        {
            "employee_id": lv.employee_id,
            "full_name": lv.employee.name,
            "designation": lv.employee.designation,
            "leave_type": lv.leave_type,
            "return_date": lv.end_date.isoformat(),
        }
        for lv in out_today_qs
    ]

    pending_qs = (
        Leave.objects.select_related("employee")
        .filter(status=Leave.Status.PENDING)
        .order_by("start_date", "applied_on")[:10]
    )
    pending_approvals = [
        {
            "id": lv.id,
            "employee_name": lv.employee.name,
            "leave_type": lv.leave_type,
            "start_date": lv.start_date.isoformat(),
            "end_date": lv.end_date.isoformat(),
            "days": lv.days_requested,
            "status": lv.status,
        }
        for lv in pending_qs
    ]

    return {
        "employees": {
            "total": emp_agg["total"],
            "active": emp_agg["active"],
            "inactive": emp_agg["inactive"],
        },
        "departments": {
            "total": Department.objects.count(),
        },
        "attendance_today": {
            "present": att_agg["present"],
            "absent": att_agg["absent"],
            "half_day": att_agg["half_day"],
            "leave": att_agg["leave"],
        },
        "leaves": {
            "pending": leave_agg["pending"],
            "approved_this_month": leave_agg["approved_this_month"],
        },
        "payroll": {
            "latest_period": latest_period_data,
            "total_net_payroll": _format_money(total_net),
        },
        "performance": {
            "total_reviews": perf_agg["total_reviews"],
            "average_rating": round(float(avg_rating), 2) if avg_rating is not None else None,
        },
        "department_headcount": department_headcount,
        "who_is_out_today": who_is_out_today,
        "pending_approvals": pending_approvals,
    }


def get_employee_dashboard_summary(user):
    """Return self-service summary metrics scoped strictly to user.employee."""
    employee = getattr(user, "employee", None)
    if employee is None:
        return {"linked": False}

    today = timezone.localdate()

    month_att_agg = Attendance.objects.filter(
        employee=employee, date__year=today.year, date__month=today.month
    ).aggregate(
        days_present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
        total_working_hours=Coalesce(Sum("working_hours"), Decimal("0.00")),
    )
    today_att = Attendance.objects.filter(employee=employee, date=today).first()

    balances = LeaveBalance.objects.filter(employee=employee, year=today.year).order_by(
        "leave_type"
    )
    leave_balances = [
        {
            "leave_type": b.leave_type,
            "year": b.year,
            "allocated_days": f"{b.allocated_days:.1f}",
            "used_days": f"{b.used_days:.1f}",
            "remaining_days": f"{b.remaining_days:.1f}",
        }
        for b in balances
    ]

    latest_payroll_row = (
        Payroll.objects.select_related("period")
        .filter(
            employee=employee,
            period__status__in=[PayrollPeriod.Status.PROCESSED, PayrollPeriod.Status.PAID],
        )
        .order_by("-period__year", "-period__month")
        .first()
    )
    if latest_payroll_row is not None:
        latest_payroll = {
            "id": latest_payroll_row.id,
            "period_label": _format_period_label(latest_payroll_row.period),
            "period_status": latest_payroll_row.period.status,
            "gross_salary": _format_money(latest_payroll_row.gross_salary),
            "total_deductions": _format_money(latest_payroll_row.total_deductions),
            "net_salary": _format_money(latest_payroll_row.net_salary),
        }
    else:
        latest_payroll = None

    unread_notifications = Notification.objects.filter(user=user, is_read=False).count()
    pending_acknowledgements = PerformanceReview.objects.filter(
        employee=employee, status=PerformanceReview.Status.SUBMITTED
    ).count()

    return {
        "linked": True,
        "employee": {
            "id": employee.id,
            "employee_code": employee.employee_code,
            "name": employee.name,
            "department": employee.department.name if employee.department else None,
            "designation": employee.designation,
        },
        "attendance_this_month": {
            "days_present": month_att_agg["days_present"],
            "total_working_hours": _format_money(month_att_agg["total_working_hours"]),
            "checked_in_today": bool(today_att and today_att.check_in is not None),
            "checked_out_today": bool(today_att and today_att.check_out is not None),
        },
        "leave_balances": leave_balances,
        "latest_payroll": latest_payroll,
        "unread_notifications": unread_notifications,
        "pending_acknowledgements": pending_acknowledgements,
    }


def build_employees_report(department_id=None, status=None):
    """Build (headers, rows) for the employees report."""
    headers = [
        "employee_code",
        "name",
        "email",
        "phone",
        "department",
        "designation",
        "date_of_joining",
        "salary",
        "status",
    ]
    qs = Employee.objects.select_related("department").order_by("employee_code")
    if department_id is not None:
        qs = qs.filter(department_id=department_id)
    if status:
        qs = qs.filter(status=status)

    rows = [
        {
            "employee_code": emp.employee_code,
            "name": emp.name,
            "email": emp.email,
            "phone": emp.phone,
            "department": emp.department.name if emp.department else "",
            "designation": emp.designation,
            "date_of_joining": emp.date_of_joining.isoformat(),
            "salary": _format_money(emp.salary),
            "status": emp.status,
        }
        for emp in qs
    ]
    return headers, rows


def build_attendance_report(month, year, department_id=None):
    """Build (headers, rows) for per-employee monthly attendance aggregation."""
    headers = [
        "employee_code",
        "employee_name",
        "department",
        "month",
        "year",
        "days_present",
        "days_absent",
        "days_half_day",
        "days_leave",
        "total_working_hours",
        "total_overtime",
    ]
    qs = Attendance.objects.filter(date__year=year, date__month=month)
    if department_id is not None:
        qs = qs.filter(employee__department_id=department_id)

    agg = (
        qs.values(
            "employee__employee_code",
            "employee__name",
            "employee__department__name",
        )
        .annotate(
            days_present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
            days_absent=Count("id", filter=Q(status=Attendance.Status.ABSENT)),
            days_half_day=Count("id", filter=Q(status=Attendance.Status.HALF_DAY)),
            days_leave=Count("id", filter=Q(status=Attendance.Status.LEAVE)),
            total_working_hours=Coalesce(Sum("working_hours"), Decimal("0.00")),
            total_overtime=Coalesce(Sum("overtime"), Decimal("0.00")),
        )
        .order_by("employee__employee_code")
    )

    rows = [
        {
            "employee_code": entry["employee__employee_code"],
            "employee_name": entry["employee__name"],
            "department": entry["employee__department__name"] or "",
            "month": month,
            "year": year,
            "days_present": entry["days_present"],
            "days_absent": entry["days_absent"],
            "days_half_day": entry["days_half_day"],
            "days_leave": entry["days_leave"],
            "total_working_hours": _format_money(entry["total_working_hours"]),
            "total_overtime": _format_money(entry["total_overtime"]),
        }
        for entry in agg
    ]
    return headers, rows


def build_leaves_report(year=None, status=None, leave_type=None):
    """Build (headers, rows) for the leaves report."""
    headers = [
        "id",
        "employee_code",
        "employee_name",
        "department",
        "leave_type",
        "start_date",
        "end_date",
        "days_requested",
        "status",
        "applied_on",
        "approved_by",
        "decided_on",
    ]
    qs = Leave.objects.select_related("employee", "employee__department", "approved_by").order_by(
        "-applied_on"
    )
    if year is not None:
        qs = qs.filter(start_date__year=year)
    if status:
        qs = qs.filter(status=status)
    if leave_type:
        qs = qs.filter(leave_type=leave_type)

    rows = [
        {
            "id": leave.id,
            "employee_code": leave.employee.employee_code,
            "employee_name": leave.employee.name,
            "department": leave.employee.department.name if leave.employee.department else "",
            "leave_type": leave.leave_type,
            "start_date": leave.start_date.isoformat(),
            "end_date": leave.end_date.isoformat(),
            "days_requested": leave.days_requested,
            "status": leave.status,
            "applied_on": leave.applied_on.date().isoformat() if leave.applied_on else "",
            "approved_by": leave.approved_by.email if leave.approved_by else "",
            "decided_on": leave.decided_on.date().isoformat() if leave.decided_on else "",
        }
        for leave in qs
    ]
    return headers, rows


def build_payroll_report(period_id=None, year=None, month=None):
    """Build (headers, rows) for the payroll report using Payroll computed properties."""
    headers = [
        "id",
        "employee_code",
        "employee_name",
        "department",
        "period_label",
        "period_status",
        "basic_salary",
        "housing_allowance",
        "transport_allowance",
        "medical_allowance",
        "bonus",
        "overtime_pay",
        "gross_salary",
        "tax",
        "pension",
        "other_deductions",
        "total_deductions",
        "net_salary",
    ]
    qs = Payroll.objects.select_related("employee", "employee__department", "period").order_by(
        "-period__year", "-period__month", "employee__employee_code"
    )
    if period_id is not None:
        qs = qs.filter(period_id=period_id)
    if year is not None:
        qs = qs.filter(period__year=year)
    if month is not None:
        qs = qs.filter(period__month=month)

    rows = [
        {
            "id": row.id,
            "employee_code": row.employee.employee_code,
            "employee_name": row.employee.name,
            "department": row.employee.department.name if row.employee.department else "",
            "period_label": _format_period_label(row.period),
            "period_status": row.period.status,
            "basic_salary": _format_money(row.basic_salary),
            "housing_allowance": _format_money(row.housing_allowance),
            "transport_allowance": _format_money(row.transport_allowance),
            "medical_allowance": _format_money(row.medical_allowance),
            "bonus": _format_money(row.bonus),
            "overtime_pay": _format_money(row.overtime_pay),
            "gross_salary": _format_money(row.gross_salary),
            "tax": _format_money(row.tax),
            "pension": _format_money(row.pension),
            "other_deductions": _format_money(row.other_deductions),
            "total_deductions": _format_money(row.total_deductions),
            "net_salary": _format_money(row.net_salary),
        }
        for row in qs
    ]
    return headers, rows


def render_csv_response(filename, headers, rows):
    """Render report rows as a downloadable, formula-injection-safe CSV HttpResponse."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    for row in rows:
        writer.writerow([_sanitize_csv_cell(row.get(col, "")) for col in headers])

    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", filename)
    response = HttpResponse(buffer.getvalue(), content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{safe_name}"'
    return response
