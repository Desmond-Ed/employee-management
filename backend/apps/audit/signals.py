"""
post_save/post_delete receivers for the four models the design doc
explicitly scopes audit logging to (see AuditLog's docstring): Employee,
Department, Leave, Payroll.

Registered in AuditConfig.ready() (apps.py), same pattern as every other
app's signals in this project (leaves, performance).
"""

from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from apps.employees.models import Department, Employee
from apps.leaves.models import Leave
from apps.payroll.models import Payroll

from .middleware import get_current_ip, get_current_user
from .models import AuditLog


def _log(action, instance):
    AuditLog.objects.create(
        user=get_current_user(),
        action=action,
        entity=type(instance).__name__,
        entity_id=instance.pk,
        description=str(instance),
        ip_address=get_current_ip(),
    )


def _register_generic(model):
    """created/updated/deleted only — used for the three models where
    the schema's action set doesn't distinguish a special update."""

    @receiver(post_save, sender=model, weak=False)
    def _on_save(sender, instance, created, **kwargs):
        _log(AuditLog.Action.CREATED if created else AuditLog.Action.UPDATED, instance)

    @receiver(post_delete, sender=model, weak=False)
    def _on_delete(sender, instance, **kwargs):
        _log(AuditLog.Action.DELETED, instance)


for _model in (Employee, Department, Payroll):
    _register_generic(_model)


# Leave gets its own handler rather than the generic one: AuditLog's
# Action choices include APPROVED/REJECTED specifically (not just
# CREATED/UPDATED/DELETED), so a Leave transitioning to approved/
# rejected is logged under that action instead of a generic "updated" —
# more useful for an audit trail that's meant to answer "who approved
# this leave and when", not just "this row changed".
@receiver(post_save, sender=Leave, weak=False)
def _on_leave_save(sender, instance, created, **kwargs):
    if created:
        action = AuditLog.Action.CREATED
    elif instance.status == Leave.Status.APPROVED:
        action = AuditLog.Action.APPROVED
    elif instance.status == Leave.Status.REJECTED:
        action = AuditLog.Action.REJECTED
    else:
        action = AuditLog.Action.UPDATED
    _log(action, instance)


@receiver(post_delete, sender=Leave, weak=False)
def _on_leave_delete(sender, instance, **kwargs):
    _log(AuditLog.Action.DELETED, instance)

