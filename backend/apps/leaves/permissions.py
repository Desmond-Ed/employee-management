"""
Permissions for the leaves app.

RBAC matrix rows this maps to (design doc, Section 5, plus the endpoint
list in Section 6):
  - "Approve/reject leave: Admin, HR, No" -> approve/reject actions
  - POST /api/v1/leaves/ is Employee-apply, PATCH .../cancel/ Employee,
    GET .../me/ Employee, GET /api/v1/leaves/ Admin/HR only.

Generic update/partial_update/destroy on a Leave row isn't in either doc
at all — restricted to Admin only, same reasoning as the attendance app's
manual-correction case: a real system needs *some* correction path, and
leaving it undocumented would be worse than flagging an explicit,
narrow addition. That correction path is blocked once a Leave is
APPROVED (see LeaveViewSet.update()/destroy()) — an approved leave has
already changed a LeaveBalance, and editing/deleting it afterward would
silently desync or strand that balance change with no record of why.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User

EMPLOYEE_SELF_SERVICE_ACTIONS = {"create", "cancel", "me"}
ADMIN_HR_ACTIONS = {"list", "approve", "reject"}


class LeavePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False

        action = getattr(view, "action", None)

        if action in EMPLOYEE_SELF_SERVICE_ACTIONS:
            return user.role == User.Role.EMPLOYEE and user.employee_id is not None

        if action in ADMIN_HR_ACTIONS:
            return user.role in (User.Role.ADMIN, User.Role.HR)

        if action == "balance":
            # Employee: own balance only (object-level scoping happens in
            # the view, since there's no single object here). Admin/HR:
            # anyone's, via ?employee=.
            return True

        if action == "retrieve":
            return True  # narrowed to "own record only" via has_object_permission

        if request.method not in SAFE_METHODS:
            return user.role == User.Role.ADMIN

        return True

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return True

        is_owner = getattr(obj.employee, "user_account", None) == user

        action = getattr(view, "action", None)
        if action == "cancel":
            return is_owner  # pending-only check happens in the view for a clean 400
        if request.method in SAFE_METHODS:
            return is_owner
        return False
