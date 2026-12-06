from rest_framework import serializers

from .models import Department, Employee


class DepartmentSerializer(serializers.ModelSerializer):
    manager_name = serializers.CharField(source="manager.name", read_only=True, default=None)
    employee_count = serializers.SerializerMethodField()

    class Meta:
        model = Department
        fields = ("id", "name", "manager", "manager_name", "budget", "employee_count")

    def get_employee_count(self, obj) -> int:
        # DepartmentViewSet.queryset annotates employee_count so list/
        # retrieve avoid a per-row query; fall back to a direct count for
        # instances that didn't come through that queryset (e.g. the
        # object handed back right after create()/update()).
        if hasattr(obj, "employee_count"):
            return obj.employee_count
        return obj.employees.count()


class EmployeeSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)

    class Meta:
        model = Employee
        fields = (
            "id",
            "employee_code",
            "name",
            "email",
            "phone",
            "department",
            "department_name",
            "designation",
            "date_of_joining",
            "salary",
            "status",
        )

