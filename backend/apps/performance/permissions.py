"""
Permissions for the performance app.

RBAC matrix row (design doc, Section 5): "Performance reviews: Admin
Full, HR Full, Employee View own".

"View own" is interpreted as "reviews where the requesting employee is
the *reviewee* (`employee` field)" — not reviews they happen to be listed
as `reviewer` on. The matrix doesn't describe a peer/manager-review
surface, so reviewer-side visibility isn't added here; if that's wanted
later it's a distinct, explicit addition rather than assumed silently.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User

EMPLOYEE_SELF_SERVICE_ACTIONS = {"me"}
ADMIN_HR_ONLY_ACTIONS = {"list", "create", "update", "partial_update", "destroy"}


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

        if action == "retrieve":
            # Narrowed to "own record only" for Employee via
            # has_object_permission below.
            return True

        return request.method in SAFE_METHODS

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return True

        if request.method not in SAFE_METHODS:
            return False

        return getattr(obj.employee, "user_account", None) == user
