"""
Event-driven notification for leave application, per design doc Section 8
("Leave applied -> notify HR/Admin"), fired via a signal rather than
called manually inside the view, which keeps notification logic out of the
core apply/approve/reject business logic.

Approve/reject notifications are deliberately NOT handled here. A
post_save signal only sees "a Leave was saved", not "status transitioned
from pending to approved"; Django doesn't track the pre-save field
values without extra bookkeeping (e.g. a pre_save handler stashing the
old value). Rather than add that machinery for two call sites, the
approve/reject views create their Notification directly at the exact
point the transition happens, which is simpler and no less "event-driven"
in practice. Flagging the asymmetry here so it doesn't look like an
oversight.
"""

from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.accounts.models import User
from apps.notifications.models import Notification

from .models import Leave


@receiver(post_save, sender=Leave)
def notify_hr_admin_on_leave_applied(sender, instance, created, **kwargs):
    if not created:
        return

    recipients = User.objects.filter(role__in=[User.Role.ADMIN, User.Role.HR])
    Notification.objects.bulk_create(
        [
            Notification(
                user=recipient,
                message=(
                    f"{instance.employee.name} applied for {instance.get_leave_type_display()} "
                    f"leave from {instance.start_date} to {instance.end_date}."
                ),
                notification_type=Notification.NotificationType.LEAVE_APPLIED,
            )
            for recipient in recipients
        ]
    )
