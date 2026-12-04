from rest_framework import serializers

from .models import PerformanceReview


class PerformanceReviewSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    department_name = serializers.CharField(
        source="employee.department.name", read_only=True, default=None
    )
    reviewer_email = serializers.CharField(
        source="reviewer.email", read_only=True, default=None
    )

    class Meta:
        model = PerformanceReview
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "department_name",
            "reviewer",
            "reviewer_email",
            "review_period",
            "review_date",
            "rating",
            "goals",
            "strengths",
            "areas_for_improvement",
            "comments",
            "status",
            "acknowledged_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "reviewer",
            "status",
            "acknowledged_at",
            "created_at",
            "updated_at",
        )
