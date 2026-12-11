from datetime import date
from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import Payroll, PayrollPeriod

OVERTIME_ANOMALY_FLAT_THRESHOLD = Decimal("500.00")
OVERTIME_ANOMALY_BASIC_RATIO = Decimal("0.15")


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

    def validate_month(self, value):
        if not 1 <= value <= 12:
            raise serializers.ValidationError("month must be between 1 and 12.")
        return value

    def validate_year(self, value):
        if not 1900 <= value <= 9999:
            raise serializers.ValidationError("year must be between 1900 and 9999.")
        return value

    def validate(self, attrs):
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError(
                {"end_date": "End date must be on or after start date."}
            )
        return attrs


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
    is_flagged = serializers.SerializerMethodField()
    flag_reason = serializers.SerializerMethodField()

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
            "is_flagged",
            "flag_reason",
            "generated_on",
            "updated_on",
        )
        read_only_fields = ("generated_on", "updated_on")

    def get_period_label(self, obj) -> str:
        return date(obj.period.year, obj.period.month, 1).strftime("%B %Y")

    @extend_schema_field(serializers.BooleanField())
    def get_is_flagged(self, obj) -> bool:
        overtime = obj.overtime_pay or Decimal("0.00")
        if overtime <= Decimal("0.00"):
            return False
        basic = obj.basic_salary or Decimal("0.00")
        return overtime >= OVERTIME_ANOMALY_FLAT_THRESHOLD or (
            basic > Decimal("0.00") and overtime >= basic * OVERTIME_ANOMALY_BASIC_RATIO
        )

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_flag_reason(self, obj) -> str | None:
        if not self.get_is_flagged(obj):
            return None
        return f"High Overtime Pay (${obj.overtime_pay:.2f})"

    def validate(self, attrs):
        # Manual create/edit (Admin-only correction path — see
        # permissions.py) still isn't allowed to touch a locked period.
        if self.instance is not None:
            current_period = self.instance.period
            if current_period.status in (
                PayrollPeriod.Status.PROCESSED,
                PayrollPeriod.Status.PAID,
            ):
                raise serializers.ValidationError(
                    f"Cannot edit payroll rows for a period that is already {current_period.status}."
                )
            if "period" in attrs and attrs["period"].pk != current_period.pk:
                raise serializers.ValidationError(
                    {"period": "Cannot move a payroll row to a different period."}
                )
            if "employee" in attrs and attrs["employee"].pk != self.instance.employee_id:
                raise serializers.ValidationError(
                    {"employee": "Cannot reassign a payroll row to a different employee."}
                )
        else:
            period = attrs.get("period")
            if period and period.status != PayrollPeriod.Status.PROCESSING:
                raise serializers.ValidationError(
                    "Manual payroll rows can only be created while the period is in 'processing' status."
                )
        return attrs
