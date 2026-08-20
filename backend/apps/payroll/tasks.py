"""
The one concrete Celery task for this phase (see config/celery.py's
docstring for scope reasoning): fanning out a notification to every
employee in a just-processed PayrollPeriod. Chosen over converting
every notification call site in the project because it's genuinely the
best fit among them — it can touch an arbitrary number of employees at
once (an org-wide payroll run), unlike leave/performance notifications
which are always exactly one recipient, so it's the one place where
"do this in the request thread" could actually become a real latency
problem as the employee count grows.
"""

from celery import shared_task

from apps.accounts.models import User

from .models import PayrollPeriod


@shared_task
def notify_period_processed_task(period_id):
    try:
        period = PayrollPeriod.objects.get(pk=period_id)
    except PayrollPeriod.DoesNotExist:
        # Task queued, then the period got deleted before a worker
        # picked it up (only possible for a still-draft period, per the
        # PROTECT/lock rules elsewhere — but a queued task shouldn't
        # assume that can never change). Nothing to notify; not an error.
        return

    # Deferred import: apps/notifications isn't imported at module load
    # time to avoid a Celery-autodiscovery-time app-loading order issue
    # (this module is imported by Celery's autodiscover_tasks() before
    # Django's app registry is guaranteed fully populated).
    from apps.notifications.models import Notification

    recipients = User.objects.filter(
        employee__payroll_records__period=period, employee__isnull=False
    ).distinct()
    period_label = f"{period.year}-{period.month:02d}"
    Notification.objects.bulk_create(
        [
            Notification(
                user=user,
                message=f"Your payroll for {period_label} has been processed.",
                notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
            )
            for user in recipients
        ]
    )
