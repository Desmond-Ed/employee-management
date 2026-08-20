from django.urls import path

from .views import EmployeeReportView, LeaveReportView, PayrollReportView

app_name = "reports"

urlpatterns = [
    path("employees/", EmployeeReportView.as_view(), name="employee-report"),
    path("leaves/", LeaveReportView.as_view(), name="leave-report"),
    path("payroll/", PayrollReportView.as_view(), name="payroll-report"),
]
