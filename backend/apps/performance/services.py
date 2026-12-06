from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.notifications.models import Notification

from .models import PerformanceReview


def submit_review(review_pk):
    """Transition a review from DRAFT -> SUBMITTED and notify the employee."""
    with transaction.atomic():
        review = (
            PerformanceReview.objects.select_for_update(of=("self",))
            .select_related("employee", "employee__department", "employee__user_account", "reviewer")
            .get(pk=review_pk)
        )
        if review.status != PerformanceReview.Status.DRAFT:
            raise ValidationError(
                {"detail": "Only draft performance reviews can be submitted."}
            )
        review.status = PerformanceReview.Status.SUBMITTED
        review.save(update_fields=["status", "updated_at"])

    recipient = getattr(review.employee, "user_account", None)
    if recipient is not None:
        Notification.objects.create(
            user=recipient,
            message=f"Your performance review for {review.review_period} has been submitted.",
            notification_type=Notification.NotificationType.PERFORMANCE_REVIEW,
        )
    return review


def acknowledge_review(review_pk, user):
    """Transition an employee's own review from SUBMITTED -> ACKNOWLEDGED."""
    with transaction.atomic():
        review = (
            PerformanceReview.objects.select_for_update(of=("self",))
            .select_related("employee", "employee__department", "employee__user_account", "reviewer")
            .get(pk=review_pk)
        )
        if review.status != PerformanceReview.Status.SUBMITTED:
            raise ValidationError(
                {"detail": "Only submitted performance reviews can be acknowledged."}
            )
        review.status = PerformanceReview.Status.ACKNOWLEDGED
        review.acknowledged_at = timezone.now()
        review.save(update_fields=["status", "acknowledged_at", "updated_at"])

    return review
