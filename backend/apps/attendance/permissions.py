"""
Permissions for the attendance app.

The RBAC matrix (design doc, Section 5) only has one attendance row:
"Attendance check-in/out: N/A (Admin) / N/A (HR) / Self (Employee)". That's
explicit about check-in/out being Employee self-service and not something
Admin/HR do. Everything else here is a reasonable extension of that, since
the matrix doesn't cover generic attendance CRUD — flagged inline below
rather than silently assumed.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User

SELF_SERVICE_ACTIONS = {"check_in", "check_out", "me"}


class AttendancePermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False

        action = getattr(view, "action", None)

        if action in SELF_SERVICE_ACTIONS:
            # Matrix: check-in/out is Employee-only, self only. Requires an
            # actual linked Employee record, not just the role — an Admin
            # or HR account with role=EMPLOYEE-shaped data isn't possible
            # here, but an Employee account with no linked Employee yet
            # (e.g. mid-onboarding) shouldn't be able to check in either.
            return user.role == User.Role.EMPLOYEE and user.employee_id is not None

        if action == "list" or action == "monthly_report":
            # Base /attendance/ list and the monthly report are Admin/HR
            # only per the design doc's endpoint list — Employee uses
            # /attendance/me/ instead, not a scoped version of this.
            return user.role in (User.Role.ADMIN, User.Role.HR)

        if action == "retrieve":
            return True  # narrowed to "own record only" via has_object_permission

        if request.method not in SAFE_METHODS:
            # NOT in the RBAC matrix: generic create/update/delete (i.e.
            # manual attendance correction, outside the check-in/out
            # flow) is restricted to Admin only. This is an addition
            # beyond the spec, made because real attendance systems need
            # a correction path — flagging it explicitly rather than
            # inventing it silently.
            return user.role == User.Role.ADMIN

        return True

    def has_object_permission(self, request, view, obj):
        if request.user.role in (User.Role.ADMIN, User.Role.HR):
            return True
        if request.method in SAFE_METHODS:
            return getattr(obj.employee, "user_account", None) == request.user
        return False
