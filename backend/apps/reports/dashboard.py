"""
GET /api/v1/dashboard/summary/ — a standalone top-level route (not
under /api/v1/reports/), matching the design doc's API list where the
two are siblings. Role-branches the response shape per Section 7:
Admin gets org-wide stats, HR gets an operational view, Employee gets a
personal view. One view class, three shapes — matches the doc's own
framing ('role-branching in the view'), not three separate endpoints.
"""

from datetime import date

from django.db.models import Count
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.attendance.models import Attendance
from apps.audit.models import AuditLog
from apps.audit.serializers import AuditLogSerializer
from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod
from apps.performance.models import PerformanceReview


class DashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if user.role == User.Role.ADMIN:
            return Response(self._admin_summary())
        if user.role == User.Role.HR:
            return Response(self._hr_summary())
        return Response(self._employee_summary(user))

    # ------------------------------------------------------------------
    def _admin_summary(self):
        today = date.today()
        department_distribution = list(
            Employee.objects.filter(status=Employee.Status.ACTIVE)
            .values("department__name")
            .annotate(count=Count("id"))
            .order_by("department__name")
        )
        recent_activity = AuditLogSerializer(
            AuditLog.objects.select_related("user")[:10], many=True
        ).data
        return {
            "role": "admin",
            "total_employees": Employee.objects.filter(status=Employee.Status.ACTIVE).count(),
            "total_departments": Department.objects.count(),
            "present_today": Attendance.objects.filter(
                date=today, status=Attendance.Status.PRESENT
            ).count(),
            "on_leave_today": Leave.objects.filter(
                status=Leave.Status.APPROVED, start_date__lte=today, end_date__gte=today
            ).count(),
            "department_distribution": [
                {"department": row["department__name"] or "Unassigned", "count": row["count"]}
                for row in department_distribution
            ],
            "payroll_overview": self._payroll_overview(),
            "recent_activity": recent_activity,
        }

    def _hr_summary(self):
        today = date.today()
        latest_period = PayrollPeriod.objects.order_by("-year", "-month").first()
        return {
            "role": "hr",
            "pending_leave_requests": Leave.objects.filter(status=Leave.Status.PENDING).count(),
            "todays_attendance": {
                "present": Attendance.objects.filter(
                    date=today, status=Attendance.Status.PRESENT
                ).count(),
                "absent": Attendance.objects.filter(
                    date=today, status=Attendance.Status.ABSENT
                ).count(),
            },
            "current_payroll_period": (
                {"id": latest_period.id, "label": str(latest_period), "status": latest_period.status}
                if latest_period
                else None
            ),
            # "Upcoming" = review_date in the future — PerformanceReview
            # has no separate scheduled-vs-conducted date field, so a
            # review dated ahead of today is read as scheduled-but-not-
            # yet-happened. Flagging the interpretation since the design
            # doc doesn't define it further.
            "upcoming_performance_reviews": list(
                PerformanceReview.objects.filter(review_date__gte=today)
                .select_related("employee")
                .order_by("review_date")
                .values("id", "employee__name", "review_date")[:5]
            ),
        }

    def _employee_summary(self, user):
        employee = getattr(user, "employee", None)
        if employee is None:
            return {"role": "employee", "detail": "No employee record linked to this account."}

        today = date.today()
        today_attendance = Attendance.objects.filter(employee=employee, date=today).first()
        latest_payroll = (
            Payroll.objects.filter(employee=employee)
            .select_related("period")
            .order_by("-period__year", "-period__month")
            .first()
        )
        latest_review = (
            PerformanceReview.objects.filter(employee=employee).order_by("-review_date").first()
        )
        balances = LeaveBalance.objects.filter(employee=employee, year=today.year)

        return {
            "role": "employee",
            "today_attendance": (
                {
                    "checked_in": today_attendance.check_in is not None,
                    "checked_out": today_attendance.check_out is not None,
                }
                if today_attendance
                else {"checked_in": False, "checked_out": False}
            ),
            "leave_balances": [
                {
                    "leave_type": b.leave_type,
                    "allocated": str(b.allocated_days),
                    "used": str(b.used_days),
                    "remaining": str(b.remaining_days),
                }
                for b in balances
            ],
            "latest_payslip": (
                {
                    "period": str(latest_payroll.period),
                    "net_salary": str(latest_payroll.net_salary),
                }
                if latest_payroll
                else None
            ),
            "latest_performance_rating": latest_review.rating if latest_review else None,
            "unread_notifications": Notification.objects.filter(
                user=user, is_read=False
            ).count(),
        }

    def _payroll_overview(self):
        latest_period = PayrollPeriod.objects.order_by("-year", "-month").first()
        if latest_period is None:
            return None
        return {
            "period": str(latest_period),
            "status": latest_period.status,
            "employee_count": latest_period.payroll_records.count(),
        }
