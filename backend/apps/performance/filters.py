import django_filters

from .models import PerformanceReview


class PerformanceReviewFilter(django_filters.FilterSet):
    department = django_filters.NumberFilter(field_name="employee__department_id")
    date_from = django_filters.DateFilter(field_name="review_date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="review_date", lookup_expr="lte")
    min_rating = django_filters.NumberFilter(field_name="rating", lookup_expr="gte")

    class Meta:
        model = PerformanceReview
        fields = ["employee", "reviewer", "department", "date_from", "date_to", "min_rating"]
