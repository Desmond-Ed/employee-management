from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.employees.models import Employee

from .models import Leave, LeaveBalance


class LeaveApplySerializer(serializers.ModelSerializer):
    """Used only for create. Deliberately excludes `employee`, `status`,
    `approved_by` — the applying employee is derived from
    request.user.employee in the view, never taken from the payload, so
    there's no way to apply for leave on someone else's behalf."""

    class Meta:
        model = Leave
        fields = ("id", "leave_type", "start_date", "end_date", "reason")

    def validate(self, attrs):
        if attrs["end_date"] < attrs["start_date"]:
            raise serializers.ValidationError({"end_date": "End date must be on or after start date."})

        # Overlap check duplicated here (API layer) so a normal apply
        # request gets a clean 400 with a field-free top-level message.
        # Leave.clean() (model layer) re-checks the same rule as a
        # defense-in-depth backstop — e.g. against a race between two
        # concurrent applies — and create() below translates that into a
        # DRF-shaped error instead of letting it surface as a 500.
        employee = self.context["request"].user.employee
        overlapping = Leave.objects.filter(
            employee=employee,
            status__in=[Leave.Status.PENDING, Leave.Status.APPROVED],
            start_date__lte=attrs["end_date"],
            end_date__gte=attrs["start_date"],
        ).exists()
        if overlapping:
            raise serializers.ValidationError(
                "You already have a pending or approved leave request that overlaps these dates."
            )
        return attrs

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(getattr(exc, "message_dict", exc.messages)) from exc


class LeaveSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    department_name = serializers.CharField(
        source="employee.department.name", read_only=True, default=None
    )
    approved_by_email = serializers.CharField(source="approved_by.email", read_only=True, default=None)
    days_requested = serializers.IntegerField(read_only=True)

    class Meta:
        model = Leave
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "department_name",
            "leave_type",
            "start_date",
            "end_date",
            "days_requested",
            "reason",
            "status",
            "applied_on",
            "approved_by",
            "approved_by_email",
            "decided_on",
        )
        read_only_fields = (
            "employee",
            "status",
            "applied_on",
            "approved_by",
            "decided_on",
        )

    def validate(self, attrs):
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({"end_date": "End date must be on or after start date."})

        if self.instance is not None and self.instance.status in (
            Leave.Status.PENDING,
            Leave.Status.APPROVED,
        ):
            overlapping = (
                Leave.objects.filter(
                    employee_id=self.instance.employee_id,
                    status__in=[Leave.Status.PENDING, Leave.Status.APPROVED],
                    start_date__lte=end_date,
                    end_date__gte=start_date,
                )
                .exclude(pk=self.instance.pk)
                .exists()
            )
            if overlapping:
                raise serializers.ValidationError(
                    "This employee already has a pending or approved leave request "
                    "that overlaps these dates."
                )
        return attrs

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(getattr(exc, "message_dict", exc.messages)) from exc


class LeaveBalanceSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    remaining_days = serializers.DecimalField(max_digits=5, decimal_places=1, read_only=True)

    class Meta:
        model = LeaveBalance
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "leave_type",
            "year",
            "allocated_days",
            "used_days",
            "remaining_days",
        )


class LeaveBalanceAllocateSerializer(serializers.Serializer):
    employee = serializers.PrimaryKeyRelatedField(queryset=Employee.objects.all())
    leave_type = serializers.ChoiceField(choices=Leave.LeaveType.choices)
    year = serializers.IntegerField(min_value=1900, max_value=9999)
    allocated_days = serializers.DecimalField(
        max_digits=5,
        decimal_places=1,
        min_value=Decimal("0.0"),
    )

    def validate_leave_type(self, value):
        if value == Leave.LeaveType.UNPAID:
            raise serializers.ValidationError("Unpaid leave does not use a leave balance.")
        return value
