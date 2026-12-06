# ADR 0003: Explicit `User.role` field and DRF permissions over Django Groups mirroring

## Status
Accepted (supersedes the Django Groups rationale in [ADR 0001](0001-django-over-node.md))

## Context
ADR 0001 originally cited Django's built-in Groups/permissions system as a way to model the Admin / HR / Employee roles. In practice, this system has three fixed roles (`admin`, `hr`, `employee`) with well-defined endpoint-level and object-level ("own record only") boundaries. Mirroring `User.role` into `django.contrib.auth.models.Group` via signals would introduce dual sources of truth, signal ordering edge cases, and extra database joins on every request without adding flexibility we need.

## Decision
Store the user's role directly on `accounts.User.role` (`TextChoices`: `admin`, `hr`, `employee`, default `employee`) and enforce authorization exclusively through shared DRF permission classes in `apps/accounts/permissions.py` (`IsAdmin`, `IsAdminOrHR`, `IsAdminOrHRReadOnlyElse`, and domain-specific subclasses of `IsOwnerOrAdminHR`).

- Role is read from `request.user.role` on every request and embedded into JWT access-token claims at login for frontend routing.
- Public registration ignores any client-supplied role and always assigns `employee`.
- Do **not** add Django Group mirroring or signals to sync `User.role` with `auth_group`.

## Consequences
- **Simpler, auditable RBAC**: One field (`User.role`) and one permission module (`apps/accounts/permissions.py`) are the single source of truth; no drift between a role column and M2M group tables.
- **Zero extra queries**: Checking `request.user.role` requires no joins against `auth_user_groups`.
- **Tradeoff**: If the product ever needed fine-grained, user-configurable per-permission roles beyond Admin / HR / Employee, we would revisit this decision and introduce a dedicated permission mapping.
