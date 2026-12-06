from django.urls import path

from .views import (
    AttendanceReportView,
    DashboardSummaryView,
    EmployeesReportView,
    LeavesReportView,
    PayrollReportView,
)

app_name = "reports"

urlpatterns = [
    path("dashboard-summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("employees/", EmployeesReportView.as_view(), name="employees-report"),
    path("attendance/", AttendanceReportView.as_view(), name="attendance-report"),
    path("leaves/", LeavesReportView.as_view(), name="leaves-report"),
    path("payroll/", PayrollReportView.as_view(), name="payroll-report"),
]
