from django.db.models.signals import post_delete, post_save, pre_save

from apps.employees.models import Department, Employee
from apps.leaves.models import Leave
from apps.payroll.models import Payroll

from .models import AuditLog
from .services import record_audit_log

# AGENTS.md hard rule: Audit scope is strictly Employee, Department, Leave, Payroll only.
AUDITED_MODELS = (Employee, Department, Leave, Payroll)


def _capture_pre_save_changes(sender, instance, **kwargs):
    if kwargs.get("raw") or instance.pk is None:
        return

    old = sender.objects.filter(pk=instance.pk).first()
    if old is None:
        return

    update_fields = kwargs.get("update_fields")
    diff = {}
    for field in sender._meta.concrete_fields:
        if (
            update_fields is not None
            and field.name not in update_fields
            and field.attname not in update_fields
        ):
            continue
        old_val = getattr(old, field.attname)
        new_val = getattr(instance, field.attname)
        if old_val != new_val:
            diff[field.name] = {"old": old_val, "new": new_val}
    instance._audit_pending_changes = diff


def _audit_post_save(sender, instance, created, **kwargs):
    if kwargs.get("raw"):
        return

    changes = {} if created else getattr(instance, "_audit_pending_changes", {})
    if hasattr(instance, "_audit_pending_changes"):
        delattr(instance, "_audit_pending_changes")

    action = AuditLog.Action.CREATE if created else AuditLog.Action.UPDATE
    record_audit_log(action=action, instance=instance, changes=changes)


def _audit_post_delete(sender, instance, **kwargs):
    record_audit_log(action=AuditLog.Action.DELETE, instance=instance)


for _model in AUDITED_MODELS:
    _label = f"{_model._meta.app_label}.{_model._meta.model_name}"
    pre_save.connect(_capture_pre_save_changes, sender=_model, dispatch_uid=f"audit_pre_save_{_label}")
    post_save.connect(_audit_post_save, sender=_model, dispatch_uid=f"audit_post_save_{_label}")
    post_delete.connect(_audit_post_delete, sender=_model, dispatch_uid=f"audit_post_delete_{_label}")
