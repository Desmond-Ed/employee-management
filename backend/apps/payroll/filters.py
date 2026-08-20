import django_filters

from .models import Payroll


class PayrollFilter(django_filters.FilterSet):
    department = django_filters.NumberFilter(field_name="employee__department_id")
    year = django_filters.NumberFilter(field_name="period__year")
    month = django_filters.NumberFilter(field_name="period__month")

    class Meta:
        model = Payroll
        fields = ["employee", "period", "department", "year", "month"]
