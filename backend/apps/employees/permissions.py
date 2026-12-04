"""
Permissions for the employees app, matching the RBAC matrix in the design
doc (Section 5, v2) exactly:

| Feature                    | Admin | HR        | Employee |
|-----------------------------|-------|-----------|----------|
| Create/update employees     | Yes   | Yes       | No       |
| Delete employees            | Yes   | No        | No       |
| Create/update departments   | Yes   | View only | No       |
| Delete departments          | Yes   | No        | No       |

Departments have no row for "view" by Employee, and the matrix scopes
Employee out of create/update entirely — so Employee gets no department
access at all here. Employees can view (not edit) their own Employee
record; queryset scoping to "own record only" happens in the ViewSet,
not here — this class only decides yes/no per request, not which rows.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import User


class DepartmentPermission(BasePermission):
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.user.role not in (User.Role.ADMIN, User.Role.HR):
            return False
        if request.method in SAFE_METHODS:
            return True  # Admin: full read, HR: view only
        return request.user.role == User.Role.ADMIN  # write/delete: Admin only


class EmployeePermission(BasePermission):
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True  # queryset scoping restricts what an Employee actually sees
        if request.method == "DELETE":
            return request.user.role == User.Role.ADMIN
        return request.user.role in (User.Role.ADMIN, User.Role.HR)  # create/update

    def has_object_permission(self, request, view, obj):
        if request.user.role in (User.Role.ADMIN, User.Role.HR):
            return True
        # Employee: read-only, and only their own record.
        if request.method in SAFE_METHODS:
            return getattr(obj, "user_account", None) == request.user
        return False
