import django_filters

from .models import PerformanceReview


class PerformanceReviewFilter(django_filters.FilterSet):
    employee = django_filters.NumberFilter(field_name="employee_id")
    department = django_filters.NumberFilter(field_name="employee__department_id")
    reviewer = django_filters.NumberFilter(field_name="reviewer_id")
    status = django_filters.ChoiceFilter(choices=PerformanceReview.Status.choices)
    review_period = django_filters.CharFilter(field_name="review_period", lookup_expr="iexact")
    rating = django_filters.NumberFilter(field_name="rating")

    class Meta:
        model = PerformanceReview
        fields = ["employee", "department", "reviewer", "status", "review_period", "rating"]
