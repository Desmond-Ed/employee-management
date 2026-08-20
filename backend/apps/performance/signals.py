"""
Event-driven notification for performance reviews, per design doc
Section 8 ("Performance review scheduled -> notify employee"), fired via
a signal rather than called manually inside the view — same pattern as
apps/leaves/signals.py's leave-applied notification.

Unlike Leave (which has a real pending -> approved/rejected workflow),
PerformanceReview has no status field — a review is "scheduled" the
moment it's created (Admin/HR have Full access, so create() *is* the
scheduling action). That makes post_save on creation the correct,
complete trigger here — there's no separate transition to worry about
missing, unlike the leave approve/reject asymmetry documented in the
leaves app.
"""

from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.notifications.models import Notification

from .models import PerformanceReview


@receiver(post_save, sender=PerformanceReview)
def notify_employee_on_review_scheduled(sender, instance, created, **kwargs):
    if not created:
        return

    recipient = getattr(instance.employee, "user_account", None)
    if recipient is None:
        # Employee row exists but has no linked User account — nothing
        # to notify. Not an error case; e.g. data imported before
        # onboarding (same as the leaves app's equivalent guard).
        return

    Notification.objects.create(
        user=recipient,
        message=(
            f"A performance review dated {instance.review_date} has been recorded "
            f"by {instance.reviewer.name}."
        ),
        notification_type=Notification.NotificationType.PERFORMANCE_REVIEW_SCHEDULED,
    )
