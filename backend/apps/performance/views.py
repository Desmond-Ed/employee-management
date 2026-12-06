from django.db.models import Avg, Count
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User

from .filters import PerformanceReviewFilter
from .models import PerformanceReview
from .permissions import PerformanceReviewPermission
from .serializers import PerformanceReviewSerializer
from .services import acknowledge_review, submit_review


class PerformanceReviewViewSet(viewsets.ModelViewSet):
    permission_classes = [PerformanceReviewPermission]
    serializer_class = PerformanceReviewSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = PerformanceReviewFilter
    ordering_fields = ["review_date", "rating", "created_at"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return PerformanceReview.objects.none()
        user = self.request.user
        qs = PerformanceReview.objects.select_related(
            "employee", "employee__department", "reviewer"
        )
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(
            employee__user_account=user,
            status__in=(
                PerformanceReview.Status.SUBMITTED,
                PerformanceReview.Status.ACKNOWLEDGED,
            ),
        )

    def perform_create(self, serializer):
        serializer.save(reviewer=self.request.user)

    @action(detail=False, methods=["get"])
    def me(self, request):
        qs = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(qs)
        serializer = self.get_serializer(page if page is not None else qs, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        review = self.get_object()
        updated = submit_review(review.pk)
        return Response(self.get_serializer(updated).data)

    @action(detail=True, methods=["post"])
    def acknowledge(self, request, pk=None):
        review = self.get_object()
        updated = acknowledge_review(review.pk, request.user)
        return Response(self.get_serializer(updated).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = PerformanceReview.objects.all()

        department_id = request.query_params.get("department")
        if department_id:
            try:
                department_id = int(department_id)
            except (TypeError, ValueError):
                return Response({"detail": "department must be a valid integer id."}, status=400)
            qs = qs.filter(employee__department_id=department_id)

        review_period = request.query_params.get("review_period")
        if review_period:
            qs = qs.filter(review_period__iexact=review_period)

        agg = qs.aggregate(
            total_reviews=Count("id"),
            average_rating=Avg("rating"),
        )
        distribution = {
            row["rating"]: row["count"]
            for row in qs.values("rating").annotate(count=Count("id")).order_by("rating")
        }
        return Response(
            {
                "total_reviews": agg["total_reviews"],
                "average_rating": (
                    round(agg["average_rating"], 2) if agg["average_rating"] is not None else None
                ),
                "rating_distribution": distribution,
            }
        )
