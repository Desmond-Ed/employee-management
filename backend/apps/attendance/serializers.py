from rest_framework import serializers

from .models import Attendance


class AttendanceSerializer(serializers.ModelSerializer):
    employee_code = serializers.CharField(source="employee.employee_code", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    department_name = serializers.CharField(
        source="employee.department.name", read_only=True, default=None
    )

    class Meta:
        model = Attendance
        fields = (
            "id",
            "employee",
            "employee_code",
            "employee_name",
            "department_name",
            "date",
            "check_in",
            "check_out",
            "working_hours",
            "overtime",
            "status",
            "location",
            "ip_address",
        )
        read_only_fields = ("working_hours", "overtime")
