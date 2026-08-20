from datetime import date

from rest_framework import serializers

from .models import Payroll, PayrollPeriod


class PayrollPeriodSerializer(serializers.ModelSerializer):
    processed_by_email = serializers.CharField(
        source="processed_by.email", read_only=True, default=None
    )
    payroll_count = serializers.IntegerField(source="payroll_records.count", read_only=True)

    class Meta:
        model = PayrollPeriod
        fields = (
            "id",
            "month",
            "year",
            "start_date",
            "end_date",
            "status",
            "processed_by",
            "processed_by_email",
            "processed_at",
            "payroll_count",
        )
        read_only_fields = ("status", "processed_by", "processed_at")


class PayrollPeriodCreateSerializer(serializers.ModelSerializer):
    """Create-only shape. `status` always starts at draft and is never
    client-settable — it only moves forward through the generate/process/
    mark-paid actions below, never via a direct PATCH to `status`."""

    class Meta:
        model = PayrollPeriod
        fields = ("id", "month", "year", "start_date", "end_date")

    def validate_month(self, value):
        if not 1 <= value <= 12:
            raise serializers.ValidationError("month must be between 1 and 12.")
        return value

    def validate(self, attrs):
        if attrs["end_date"] < attrs["start_date"]:
            raise serializers.ValidationError(
                {"end_date": "End date must be on or after start date."}
            )
        return attrs


class PayrollSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    department_name = serializers.CharField(
        source="employee.department.name", read_only=True, default=None
    )
    period_label = serializers.SerializerMethodField()
    period_status = serializers.CharField(source="period.status", read_only=True)
    gross_salary = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    total_deductions = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    net_salary = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Payroll
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "department_name",
            "period",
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
            "generated_on",
            "updated_on",
        )
        read_only_fields = ("generated_on", "updated_on")

    def get_period_label(self, obj):
        return date(obj.period.year, obj.period.month, 1).strftime("%B %Y")

    def validate(self, attrs):
        # Manual create/edit (Admin-only correction path — see
        # permissions.py) still isn't allowed to touch a locked period.
        period = attrs.get("period") or getattr(self.instance, "period", None)
        if period and period.status in (
            PayrollPeriod.Status.PROCESSED,
            PayrollPeriod.Status.PAID,
        ):
            raise serializers.ValidationError(
                f"Cannot create or edit payroll rows for a period that is already "
                f"{period.status}."
            )
        return attrs
