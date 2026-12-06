from celery import shared_task

from apps.accounts.models import User
from apps.notifications.models import Notification

from .models import PayrollPeriod


@shared_task
def notify_period_processed_task(period_id):
    """Send PAYROLL_PROCESSED notifications to all employees in the processed period."""
    period = PayrollPeriod.objects.filter(pk=period_id).first()
    if period is None:
        return 0
    recipients = User.objects.filter(
        employee__payroll_records__period=period,
        employee__isnull=False,
    ).distinct()
    period_label = f"{period.year}-{period.month:02d}"
    notifications = [
        Notification(
            user=user,
            message=f"Your payroll for {period_label} has been processed.",
            notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
        )
        for user in recipients
    ]
    Notification.objects.bulk_create(notifications)
    return len(notifications)
