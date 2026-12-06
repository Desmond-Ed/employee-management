from django.conf import settings
from django.db import models


class Notification(models.Model):
    class NotificationType(models.TextChoices):
        # Grows as later phases add their own triggers (payroll processed,
        # performance review scheduled, etc. — see design doc Section 8).
        # Only the leave-related ones exist yet because leaves is the only
        # phase that's actually wired up to fire them so far.
        LEAVE_APPLIED = "leave_applied", "Leave applied"
        LEAVE_APPROVED = "leave_approved", "Leave approved"
        LEAVE_REJECTED = "leave_rejected", "Leave rejected"
        # Added in Phase 6 (payroll) — see apps/payroll/views.py's
        # _notify_period_processed(), fired on the processing -> processed
        # transition per the design doc's notifications table.
        PAYROLL_PROCESSED = "payroll_processed", "Payroll processed"
        # Added in Phase 7 (performance) — fired when a review is submitted
        # to the employee for acknowledgement.
        PERFORMANCE_REVIEW = "performance_review", "Performance review"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    message = models.TextField()
    notification_type = models.CharField(max_length=30, choices=NotificationType.choices)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "is_read"], name="notif_user_is_read_idx"),
        ]

    def __str__(self):
        return f"{self.user} — {self.notification_type} ({'read' if self.is_read else 'unread'})"
