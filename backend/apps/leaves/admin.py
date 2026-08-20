from django.contrib import admin

from .models import Leave, LeaveBalance


@admin.register(Leave)
class LeaveAdmin(admin.ModelAdmin):
    list_display = ("employee", "leave_type", "start_date", "end_date", "status", "applied_on")
    list_filter = ("status", "leave_type")
    search_fields = ("employee__employee_code", "employee__name")
    date_hierarchy = "start_date"


@admin.register(LeaveBalance)
class LeaveBalanceAdmin(admin.ModelAdmin):
    list_display = ("employee", "leave_type", "year", "allocated_days", "used_days", "remaining_days")
    list_filter = ("leave_type", "year")
    search_fields = ("employee__employee_code", "employee__name")
