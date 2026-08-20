from rest_framework import serializers

from apps.employees.models import Employee

from .models import PerformanceReview


class PerformanceReviewSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    department_name = serializers.CharField(
        source="employee.department.name", read_only=True, default=None
    )
    reviewer_code = serializers.CharField(source="reviewer.employee_code", read_only=True)
    reviewer_name = serializers.CharField(source="reviewer.name", read_only=True)

    class Meta:
        model = PerformanceReview
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "department_name",
            "reviewer",
            "reviewer_code",
            "reviewer_name",
            "rating",
            "feedback",
            "goals",
            "review_date",
        )

    def validate_reviewer(self, value):
        # Not in the design doc explicitly, but letting a reviewer be
        # inactive would produce a review record attributed to someone
        # no longer at the org — worth a clean 400 rather than silently
        # allowing it.
        if value.status == Employee.Status.INACTIVE:
            raise serializers.ValidationError("Reviewer must be an active employee.")
        return value
