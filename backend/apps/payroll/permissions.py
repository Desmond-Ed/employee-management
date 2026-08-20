"""
Permissions for the payroll app.

RBAC matrix rows this maps to (design doc, Section 5):
  - "Generate payroll: Admin Yes, HR Yes, Employee No"
  - "View payroll: Admin All, HR All, Employee Own only"

Generic create/update/delete on an individual Payroll row, outside the
generate/process/mark-paid workflow, isn't in the matrix at all — same
situation as Attendance's manual-correction case and Leave's generic
edit/delete. Restricted to Admin only, and additionally blocked once the
owning period is processed/paid (checked in the view, since that's a
state check rather than a role check).
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User

EMPLOYEE_SELF_SERVICE_ACTIONS = {"me"}
ADMIN_HR_LIST_ACTIONS = {"list"}
ADMIN_HR_WRITE_ACTIONS = {"create", "update", "partial_update"}


class PayrollPermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False

        action = getattr(view, "action", None)

        if action in EMPLOYEE_SELF_SERVICE_ACTIONS:
            return user.role == User.Role.EMPLOYEE and user.employee_id is not None

        if action in ADMIN_HR_LIST_ACTIONS:
            return user.role in (User.Role.ADMIN, User.Role.HR)

        if action in ("retrieve", "slip"):
            # Narrowed to "own record only" for Employee via
            # has_object_permission below.
            return True

        if action in ADMIN_HR_WRITE_ACTIONS:
            # Manual create/edit of a payroll row (correction path,
            # outside batch generation) — Admin only, per module docstring.
            return user.role == User.Role.ADMIN

        if request.method not in SAFE_METHODS:
            return user.role == User.Role.ADMIN

        return True

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return True

        is_owner = getattr(obj.employee, "user_account", None) == user
        if request.method in SAFE_METHODS:
            return is_owner
        return False


class PayrollPeriodPermission(BasePermission):
    """Period metadata (list/retrieve) and generate/process are Admin/HR,
    matching the "generate payroll" matrix row. Deleting a period is
    Admin-only — same reasoning as HR being unable to delete a
    Department: destructive, structural, and not something the matrix
    grants HR.

    mark-paid is Admin-only too — an explicit interpretation beyond the
    matrix (which doesn't distinguish sub-actions within "generate
    payroll"). Segregation of duties: HR prepares/reviews the numbers
    (generate, process), but confirming money actually left the
    building is a distinct, higher-trust authority — the same
    "operational vs. structural/irreversible" split already applied to
    period deletion.
    """

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False

        if request.method == "DELETE":
            return user.role == User.Role.ADMIN

        if getattr(view, "action", None) == "mark_paid":
            return user.role == User.Role.ADMIN

        return user.role in (User.Role.ADMIN, User.Role.HR)
