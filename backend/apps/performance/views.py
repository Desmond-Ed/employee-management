from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User

from .filters import PerformanceReviewFilter
from .models import PerformanceReview
from .permissions import PerformanceReviewPermission
from .serializers import PerformanceReviewSerializer


class PerformanceReviewViewSet(viewsets.ModelViewSet):
    permission_classes = [PerformanceReviewPermission]
    serializer_class = PerformanceReviewSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = PerformanceReviewFilter
    ordering_fields = ["review_date", "rating"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return PerformanceReview.objects.none()
        user = self.request.user
        qs = PerformanceReview.objects.select_related(
            "employee", "employee__department", "reviewer"
        )
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(employee__user_account=user)

    @action(detail=False, methods=["get"])
    def me(self, request):
        qs = self.filter_queryset(
            self.get_queryset().filter(employee__user_account=request.user)
        )
        page = self.paginate_queryset(qs)
        serializer = self.get_serializer(page if page is not None else qs, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)
