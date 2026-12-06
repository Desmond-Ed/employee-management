from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee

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

    # --- Additional RBAC 403 & Validation ---

    def test_employee_cannot_update_employee_record(self):
        self.auth(self.employee_user)
        resp = self.client.patch(
            f"/api/v1/employees/{self.employee.id}/", {"designation": "CEO"}, format="json"
        )
        self.assertEqual(resp.status_code, 403)

    def test_hr_cannot_update_department(self):
        self.auth(self.hr)
        resp = self.client.patch(
            f"/api/v1/departments/{self.department.id}/", {"name": "Renamed"}, format="json"
        )
        self.assertEqual(resp.status_code, 403)

    def test_employee_cannot_mutate_department(self):
        self.auth(self.employee_user)
        self.assertEqual(
            self.client.post("/api/v1/departments/", {"name": "New", "budget": 0}, format="json").status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/departments/{self.department.id}/", {"name": "X"}, format="json"
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/departments/{self.department.id}/").status_code, 403
        )

    def test_negative_salary_and_budget_rejected(self):
        self.auth(self.admin)
        bad_dept = self.client.post(
            "/api/v1/departments/", {"name": "NegDept", "budget": "-10.00"}, format="json"
        )
        self.assertEqual(bad_dept.status_code, 400)
        bad_emp = self.client.patch(
            f"/api/v1/employees/{self.employee.id}/", {"salary": "-500.00"}, format="json"
        )
        self.assertEqual(bad_emp.status_code, 400)
