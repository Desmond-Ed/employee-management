import django_filters
from django import forms

from .models import AuditLog


class _IntegerFilter(django_filters.Filter):
    field_class = forms.IntegerField


class AuditLogFilter(django_filters.FilterSet):
    model_name = django_filters.CharFilter(field_name="model_name", lookup_expr="iexact")
    action = django_filters.ChoiceFilter(choices=AuditLog.Action.choices)
    actor = _IntegerFilter(
        field_name="actor_id",
        min_value=1,
        max_value=9223372036854775807,
    )
    date_from = django_filters.DateFilter(field_name="timestamp__date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="timestamp__date", lookup_expr="lte")

    class Meta:
        model = AuditLog
        fields = ["model_name", "action", "actor", "date_from", "date_to"]
