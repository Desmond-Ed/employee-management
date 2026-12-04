import json
from contextlib import contextmanager
from contextvars import ContextVar, Token
from typing import Any

from django.core.serializers.json import DjangoJSONEncoder

from .models import AuditLog

_audit_actor: ContextVar[Any | None] = ContextVar("audit_actor", default=None)


def set_audit_actor(actor: Any | None) -> Token:
    """Bind the current request/operation actor into context-local storage."""
    return _audit_actor.set(actor)


def get_audit_actor() -> Any | None:
    """Return the current context-local audit actor, or None when unset."""
    return _audit_actor.get()


def reset_audit_actor(token: Token) -> None:
    """Restore the previous context-local audit actor using a ContextVar token."""
    _audit_actor.reset(token)


def clear_audit_actor() -> None:
    """Clear the current context-local audit actor."""
    _audit_actor.set(None)


@contextmanager
def audit_actor(actor: Any | None):
    """Context manager to temporarily bind an audit actor for the wrapped block."""
    token = set_audit_actor(actor)
    try:
        yield
    finally:
        reset_audit_actor(token)


def _normalize_actor(actor: Any | None):
    if actor is None:
        return None
    if not getattr(actor, "is_authenticated", False):
        return None
    if getattr(actor, "pk", None) is None:
        return None
    return actor


def _normalize_changes(changes: dict | None) -> dict:
    if not changes:
        return {}
    return json.loads(json.dumps(changes, cls=DjangoJSONEncoder))


def _safe_object_repr(instance: Any, model_name: str, object_id: str) -> str:
    try:
        return str(instance)[:255]
    except Exception:
        return f"{model_name}({object_id})"[:255]


def record_audit_log(
    action: str,
    instance: Any,
    actor: Any | None = None,
    changes: dict | None = None,
) -> AuditLog:
    """Create an AuditLog row safely for the given action and model instance."""
    resolved_actor = _normalize_actor(actor if actor is not None else get_audit_actor())
    model_name = instance.__class__.__name__[:50]
    object_id = "" if instance.pk is None else str(instance.pk)[:64]
    object_repr = _safe_object_repr(instance, model_name, object_id)

    return AuditLog.objects.create(
        actor=resolved_actor,
        action=action,
        model_name=model_name,
        object_id=object_id,
        object_repr=object_repr,
        changes=_normalize_changes(changes),
    )
