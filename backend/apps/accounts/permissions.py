"""
Shared permission classes implementing the RBAC matrix from the system
design doc (Section 5, v2). Domain apps (employees, attendance, leaves,
payroll, ...) compose these rather than redefining role checks locally, so
the access matrix stays enforced in one place.

Role is always read from request.user.role — never from request data.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import User


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == User.Role.ADMIN)


class IsAdminOrHR(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in (User.Role.ADMIN, User.Role.HR)
        )


class IsAdminOrHRReadOnlyElse(BasePermission):
    """Admin/HR full access; anyone else (still authenticated) read-only.
    Matches e.g. Department: Admin full, HR view-only per the matrix —
    combine with a stricter object check if HR write access differs from
    'read only'."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.role == User.Role.ADMIN


class IsOwnerOrAdminHR(BasePermission):
    """Object-level check for 'employee can only see their own record'
    endpoints (payroll, leave, attendance, performance). Assumes the
    object exposes `.employee.user_account` or an equivalent owner link —
    domain apps should subclass and override `get_owner_user(obj)` once
    Employee exists (Phase 3) rather than duplicating this logic."""

    def has_object_permission(self, request, view, obj):
        if request.user.role in (User.Role.ADMIN, User.Role.HR):
            return True
        owner = self.get_owner_user(obj)
        return owner == request.user

    def get_owner_user(self, obj):
        raise NotImplementedError("Subclasses must define how to resolve the owning user from obj.")
