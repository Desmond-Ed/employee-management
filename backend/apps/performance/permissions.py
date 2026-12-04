"""
Permissions for the performance app.

RBAC matrix row (AGENTS.md):
  - Performance reviews: Admin Full | HR Full | Employee View own
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User

EMPLOYEE_SELF_SERVICE_ACTIONS = {"me", "acknowledge"}
ADMIN_HR_ONLY_ACTIONS = {"create", "update", "partial_update", "destroy", "submit", "summary"}


class PerformanceReviewPermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False

        action = getattr(view, "action", None)

        if action in EMPLOYEE_SELF_SERVICE_ACTIONS:
            return user.role == User.Role.EMPLOYEE and user.employee_id is not None

        if action in ADMIN_HR_ONLY_ACTIONS:
            return user.role in (User.Role.ADMIN, User.Role.HR)

        if action in ("list", "retrieve"):
            return True

        return user.role in (User.Role.ADMIN, User.Role.HR)

    def has_object_permission(self, request, view, obj):
        user = request.user
        action = getattr(view, "action", None)

        if user.role in (User.Role.ADMIN, User.Role.HR):
            return action not in EMPLOYEE_SELF_SERVICE_ACTIONS

        is_owner = getattr(obj.employee, "user_account", None) == user
        if action == "acknowledge":
            return is_owner
        if request.method in SAFE_METHODS:
            return is_owner
        return False
