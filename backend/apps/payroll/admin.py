from django.contrib import admin

from .models import Payroll, PayrollPeriod


@admin.register(PayrollPeriod)
class PayrollPeriodAdmin(admin.ModelAdmin):
    list_display = ("__str__", "month", "year", "status", "processed_by", "processed_at")
    list_filter = ("status", "year")
    ordering = ("-year", "-month")
    search_fields = ("year", "month")


@admin.register(Payroll)
class PayrollAdmin(admin.ModelAdmin):
    list_display = ("employee", "period", "basic_salary", "net_salary", "generated_on")
    list_filter = ("period",)
    search_fields = ("employee__employee_code", "employee__name")
    autocomplete_fields = ("employee", "period")

    @admin.display(description="Net salary")
    def net_salary(self, obj):
        return obj.net_salary
