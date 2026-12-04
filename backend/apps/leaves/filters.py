import django_filters

from .models import Leave


class LeaveFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter(field_name="start_date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="end_date", lookup_expr="lte")
    department = django_filters.NumberFilter(field_name="employee__department_id")

    class Meta:
        model = Leave
        fields = ["employee", "leave_type", "status", "date_from", "date_to", "department"]
