from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.leaves.models import Leave
from apps.payroll.models import Payroll, PayrollPeriod

User = get_user_model()


class EmployeeDepartmentRBACTests(APITestCase):
    """
    Every 'No' in the RBAC matrix (design doc, Section 5) gets an
    assertion here that it actually returns 403 — per the testing
    priorities in the process doc, permission boundaries are
    non-negotiable, not just endpoint smoke tests.
    """

    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
        )
        self.employee_user = User.objects.create_user(
            username="emp", email="emp@test.com", password="pw12345", role=User.Role.EMPLOYEE
        )
        self.other_employee_user = User.objects.create_user(
            username="emp2", email="emp2@test.com", password="pw12345", role=User.Role.EMPLOYEE
        )

        self.department = Department.objects.create(name="Engineering", budget=100000)

        self.employee = Employee.objects.create(
            employee_code="EMP001",
            name="Jane Doe",
            email="jane@test.com",
            department=self.department,
            date_of_joining=date(2024, 1, 1),
            salary=90000,
        )
        self.employee_user.employee = self.employee
        self.employee_user.save()

        self.other_employee = Employee.objects.create(
            employee_code="EMP002",
            name="John Smith",
            email="john@test.com",
            department=self.department,
            date_of_joining=date(2024, 1, 1),
            salary=85000,
        )
        self.other_employee_user.employee = self.other_employee
        self.other_employee_user.save()

    def auth(self, user):
        self.client.force_authenticate(user=user)

    # --- Employees: create/update ---

    def test_admin_can_create_employee(self):
        self.auth(self.admin)
        resp = self.client.post(
            "/api/v1/employees/",
            {
                "employee_code": "EMP003",
                "name": "New Person",
                "email": "new@test.com",
                "date_of_joining": "2024-01-01",
                "salary": "50000",
            },
        )
        self.assertEqual(resp.status_code, 201)

    def test_hr_can_create_employee(self):
        self.auth(self.hr)
        resp = self.client.post(
            "/api/v1/employees/",
            {
                "employee_code": "EMP004",
                "name": "Another Person",
                "email": "another@test.com",
                "date_of_joining": "2024-01-01",
                "salary": "50000",
            },
        )
        self.assertEqual(resp.status_code, 201)

    def test_employee_cannot_create_employee(self):
        self.auth(self.employee_user)
        resp = self.client.post(
            "/api/v1/employees/",
            {
                "employee_code": "EMP005",
                "name": "Nope",
                "email": "nope@test.com",
                "date_of_joining": "2024-01-01",
                "salary": "1",
            },
        )
        self.assertEqual(resp.status_code, 403)

    # --- Employees: delete ---

    def test_admin_can_delete_employee(self):
        self.auth(self.admin)
        resp = self.client.delete(f"/api/v1/employees/{self.other_employee.id}/")
        self.assertEqual(resp.status_code, 204)

    def test_hr_cannot_delete_employee(self):
        self.auth(self.hr)
        resp = self.client.delete(f"/api/v1/employees/{self.other_employee.id}/")
        self.assertEqual(resp.status_code, 403)

    def test_employee_cannot_delete_employee(self):
        self.auth(self.employee_user)
        resp = self.client.delete(f"/api/v1/employees/{self.other_employee.id}/")
        self.assertEqual(resp.status_code, 403)

    # --- Employees: cross-employee visibility ---

    def test_employee_cannot_view_another_employees_record(self):
        self.auth(self.employee_user)
        resp = self.client.get(f"/api/v1/employees/{self.other_employee.id}/")
        self.assertEqual(resp.status_code, 404)  # excluded from queryset entirely

    def test_employee_list_only_returns_own_record(self):
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/employees/")
        codes = [row["employee_code"] for row in resp.data["results"]]
        self.assertEqual(codes, ["EMP001"])

    def test_employee_can_view_own_record_via_me(self):
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/employees/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["employee_code"], "EMP001")

    def test_admin_can_view_any_employee(self):
        self.auth(self.admin)
        resp = self.client.get(f"/api/v1/employees/{self.other_employee.id}/")
        self.assertEqual(resp.status_code, 200)

    # --- Departments: create/update ---

    def test_admin_can_create_department(self):
        self.auth(self.admin)
        resp = self.client.post("/api/v1/departments/", {"name": "Sales", "budget": "10000"})
        self.assertEqual(resp.status_code, 201)

    def test_hr_cannot_create_department(self):
        self.auth(self.hr)
        resp = self.client.post("/api/v1/departments/", {"name": "Marketing", "budget": "10000"})
        self.assertEqual(resp.status_code, 403)

    def test_hr_can_view_departments(self):
        self.auth(self.hr)
        resp = self.client.get("/api/v1/departments/")
        self.assertEqual(resp.status_code, 200)

    def test_employee_cannot_view_departments(self):
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/departments/")
        self.assertEqual(resp.status_code, 403)

    # --- Departments: delete ---

    def test_admin_can_delete_department(self):
        self.auth(self.admin)
        dept = Department.objects.create(name="Temp", budget=0)
        resp = self.client.delete(f"/api/v1/departments/{dept.id}/")
        self.assertEqual(resp.status_code, 204)

    def test_hr_cannot_delete_department(self):
        self.auth(self.hr)
        resp = self.client.delete(f"/api/v1/departments/{self.department.id}/")
        self.assertEqual(resp.status_code, 403)

    # --- Unauthenticated ---

    def test_unauthenticated_request_rejected(self):
        resp = self.client.get("/api/v1/employees/")
        self.assertEqual(resp.status_code, 401)


class EmployeeDeletionProtectionTests(APITestCase):
    """QA finding: Employee's fact-table FKs (Attendance, Leave,
    LeaveBalance, Payroll, PerformanceReview) originally used
    on_delete=CASCADE, so deleting an Employee silently wiped out paid
    payroll and approved leave history — completely bypassing the
    row-level locks added elsewhere (payroll's processed/paid lock,
    leave's approved lock), since a DB-level cascade never touches any
    view or serializer. Fixed by switching those FKs to PROTECT — see
    docs/adr/0004. This class verifies the fix and its clean-400
    translation of the resulting ProtectedError.
    """

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
        )

    def test_admin_cannot_delete_employee_with_payroll_history(self):
        emp = Employee.objects.create(
            employee_code="EMP100", name="Has Payroll", email="hp@test.com",
            department=self.dept, date_of_joining=date(2024, 1, 1), salary=50000,
        )
        period = PayrollPeriod.objects.create(
            month=1, year=2099, start_date=date(2099, 1, 1), end_date=date(2099, 1, 31),
            status=PayrollPeriod.Status.PAID,
        )
        Payroll.objects.create(employee=emp, period=period, basic_salary=50000)

        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/employees/{emp.id}/")
        self.assertEqual(resp.status_code, 400)
        self.assertTrue(Employee.objects.filter(id=emp.id).exists())

    def test_admin_cannot_delete_employee_with_leave_history(self):
        emp = Employee.objects.create(
            employee_code="EMP101", name="Has Leave", email="hl@test.com",
            department=self.dept, date_of_joining=date(2024, 1, 1), salary=50000,
        )
        Leave.objects.create(
            employee=emp, leave_type="casual", start_date=date(2027, 1, 5),
            end_date=date(2027, 1, 7), status=Leave.Status.APPROVED,
        )

        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/employees/{emp.id}/")
        self.assertEqual(resp.status_code, 400)
        self.assertTrue(Employee.objects.filter(id=emp.id).exists())

    def test_delete_error_message_is_clean_not_a_raw_500(self):
        emp = Employee.objects.create(
            employee_code="EMP102", name="Has History", email="hh@test.com",
            department=self.dept, date_of_joining=date(2024, 1, 1), salary=50000,
        )
        period = PayrollPeriod.objects.create(
            month=2, year=2099, start_date=date(2099, 2, 1), end_date=date(2099, 2, 28)
        )
        Payroll.objects.create(employee=emp, period=period, basic_salary=50000)

        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/employees/{emp.id}/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("detail", resp.data)
        self.assertIn("inactive", resp.data["detail"])

    def test_admin_can_still_delete_employee_with_no_history(self):
        """The protection is specifically about existing fact-table
        rows — a fresh, mistakenly-created Employee with nothing
        attached yet should still be hard-deletable."""
        emp = Employee.objects.create(
            employee_code="EMP103", name="No History", email="nh@test.com",
            department=self.dept, date_of_joining=date(2024, 1, 1), salary=50000,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/employees/{emp.id}/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(Employee.objects.filter(id=emp.id).exists())

    def test_deactivating_instead_of_deleting_is_the_supported_offboarding_path(self):
        emp = Employee.objects.create(
            employee_code="EMP104", name="Leaving Co", email="lc@test.com",
            department=self.dept, date_of_joining=date(2024, 1, 1), salary=50000,
        )
        period = PayrollPeriod.objects.create(
            month=3, year=2099, start_date=date(2099, 3, 1), end_date=date(2099, 3, 31)
        )
        Payroll.objects.create(employee=emp, period=period, basic_salary=50000)

        self.client.force_authenticate(self.admin)
        resp = self.client.patch(
            f"/api/v1/employees/{emp.id}/", {"status": "inactive"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        emp.refresh_from_db()
        self.assertEqual(emp.status, Employee.Status.INACTIVE)
