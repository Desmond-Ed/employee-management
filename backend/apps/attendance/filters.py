import django_filters

from .models import Attendance


class AttendanceFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter(field_name="date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="date", lookup_expr="lte")
    department = django_filters.NumberFilter(field_name="employee__department_id")

    class Meta:
        model = Attendance
        fields = ["employee", "status", "date_from", "date_to", "department"]
