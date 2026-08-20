from django.db.models import Count
from django.db.models.deletion import ProtectedError
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.models import User

from .models import Department, Employee
from .permissions import DepartmentPermission, EmployeePermission
from .serializers import DepartmentSerializer, EmployeeSerializer


class DepartmentViewSet(viewsets.ModelViewSet):
    """Admin: full CRUD. HR: read only. Employee: no access (per RBAC
    matrix — departments aren't in Employee's row at all)."""

    # select_related("manager") + annotate(employee_count=...) avoid an
    # N+1: without these, DepartmentSerializer.manager_name and
    # .employee_count each issue one extra query per row on every list
    # request (a `department.manager.name` lookup and a
    # `department.employees.count()` call per department).
    #
    # .annotate() with an aggregate forces a GROUP BY, which silently
    # clears Department's default `Meta.ordering = ["name"]` — re-asserting
    # .order_by("name") here avoids DRF's pagination becoming
    # non-deterministic across pages (UnorderedObjectListWarning).
    queryset = (
        Department.objects.select_related("manager")
        .annotate(employee_count=Count("employees", distinct=True))
        .order_by("name")
    )
    serializer_class = DepartmentSerializer
    permission_classes = [DepartmentPermission]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name"]
    ordering_fields = ["name", "budget"]


class EmployeeViewSet(viewsets.ModelViewSet):
    """
    Admin: full CRUD. HR: create/update, no delete. Employee: read-only,
    and only their own record — enforced twice, deliberately:

    - get_queryset() scopes what an Employee's LIST can ever return, so
      pagination/search/filtering can't be used to enumerate other
      employees' records.
    - EmployeePermission.has_object_permission() scopes RETRIEVE the
      same way, as defense in depth if get_queryset is ever bypassed
      (e.g. a future custom action that queries Employee directly).
    """

    serializer_class = EmployeeSerializer
    permission_classes = [EmployeePermission]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["department", "status", "designation"]
    search_fields = ["employee_code", "name", "email"]
    ordering_fields = ["employee_code", "name", "date_of_joining", "salary"]

    def get_queryset(self):
        user = self.request.user
        qs = Employee.objects.select_related("department")
        if user.role in (User.Role.ADMIN, User.Role.HR):
            return qs
        return qs.filter(user_account=user)

    def destroy(self, request, *args, **kwargs):
        # Every fact table referencing Employee (Attendance, Leave,
        # LeaveBalance, Payroll, PerformanceReview) uses on_delete=PROTECT
        # rather than CASCADE — see docs/adr/0004. Deleting an employee
        # with any history raises ProtectedError at the DB layer; without
        # this, that surfaces as an unhandled 500 instead of a clean,
        # actionable 400. An employee who has left should be deactivated
        # (status=inactive), not hard-deleted — this endpoint stays
        # reserved for genuine data-entry mistakes with no history yet.
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "Cannot delete this employee: they have existing attendance, "
                        "leave, payroll, or performance review records. Set their "
                        "status to 'inactive' instead."
                    )
                },
                status=400,
            )

    @action(detail=False, methods=["get"])
    def me(self, request):
        """GET /api/v1/employees/me/ — convenience lookup for the
        Employee dashboard, equivalent to filtering the list to self but
        without needing to know your own Employee id up front."""
        employee = Employee.objects.filter(user_account=request.user).first()
        if employee is None:
            return Response(
                {"detail": "No employee record is linked to this account."},
                status=404,
            )
        return Response(self.get_serializer(employee).data)
