from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.leaves.models import Leave
from apps.payroll.models import Payroll, PayrollPeriod

User = get_user_model()


def _make_admin():
    return User.objects.create_user(
        username="admin", email="admin@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
    )


def _make_employee_with_user(code, email, department, salary=50000):
    employee = Employee.objects.create(
        employee_code=code, name=f"Test {code}", email=email, department=department,
        date_of_joining=date(2024, 1, 1), salary=salary,
    )
    user = User.objects.create_user(
        username=code, email=email, password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE, employee=employee
    )
    return employee, user


class ReportsAccessAPITests(APITestCase):
    """Reports aren't in the RBAC matrix as their own row, but every
    report aggregates cross-employee data — Admin/HR only, same default
    used everywhere else that isn't explicitly scoped to 'own'."""

    def setUp(self):
        self.admin = _make_admin()
        self.dept = Department.objects.create(name="Eng", budget=1000)
        _, self.emp_user = _make_employee_with_user("E1", "e1@test.com", self.dept)

    def test_employee_cannot_access_employee_report(self):
        self.client.force_authenticate(self.emp_user)
        resp = self.client.get("/api/v1/reports/employees/")
        self.assertEqual(resp.status_code, 403)

    def test_employee_cannot_access_leave_report(self):
        self.client.force_authenticate(self.emp_user)
        resp = self.client.get("/api/v1/reports/leaves/")
        self.assertEqual(resp.status_code, 403)

    def test_employee_cannot_access_payroll_report(self):
        self.client.force_authenticate(self.emp_user)
        resp = self.client.get("/api/v1/reports/payroll/")
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_access_all_three_reports(self):
        self.client.force_authenticate(self.admin)
        for path in ("employees", "leaves", "payroll"):
            resp = self.client.get(f"/api/v1/reports/{path}/")
            self.assertEqual(resp.status_code, 200, path)

    def test_unauthenticated_cannot_access_reports(self):
        resp = self.client.get("/api/v1/reports/employees/")
        self.assertEqual(resp.status_code, 401)


class EmployeeReportTests(APITestCase):
    def setUp(self):
        self.admin = _make_admin()
        self.dept = Department.objects.create(name="Eng", budget=1000)
        self.client.force_authenticate(self.admin)

    def test_headcount_split_by_active_inactive(self):
        Employee.objects.create(
            employee_code="A1", name="Active", email="a1@test.com", department=self.dept,
            date_of_joining=date(2024, 1, 1), salary=1000, status=Employee.Status.ACTIVE,
        )
        Employee.objects.create(
            employee_code="A2", name="Inactive", email="a2@test.com", department=self.dept,
            date_of_joining=date(2024, 1, 1), salary=1000, status=Employee.Status.INACTIVE,
        )
        resp = self.client.get("/api/v1/reports/employees/")
        row = next(r for r in resp.data["results"] if r["department"] == "Eng")
        self.assertEqual(row["active"], 1)
        self.assertEqual(row["inactive"], 1)
        self.assertEqual(row["total"], 2)

    def test_csv_export_returns_csv_content_type(self):
        resp = self.client.get("/api/v1/reports/employees/?export=csv")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "text/csv")


class LeaveReportTests(APITestCase):
    def setUp(self):
        self.admin = _make_admin()
        self.dept = Department.objects.create(name="Eng", budget=1000)
        self.emp, _ = _make_employee_with_user("E2", "e2@test.com", self.dept)
        self.client.force_authenticate(self.admin)

    def test_grouped_by_type_and_status(self):
        Leave.objects.create(
            employee=self.emp, leave_type="casual", start_date=date(2027, 1, 5),
            end_date=date(2027, 1, 6), status=Leave.Status.PENDING,
        )
        Leave.objects.create(
            employee=self.emp, leave_type="sick", start_date=date(2027, 2, 5),
            end_date=date(2027, 2, 6), status=Leave.Status.PENDING,
        )
        resp = self.client.get("/api/v1/reports/leaves/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["results"]), 2)

    def test_date_range_filter(self):
        Leave.objects.create(
            employee=self.emp, leave_type="casual", start_date=date(2027, 1, 5),
            end_date=date(2027, 1, 6), status=Leave.Status.PENDING,
        )
        Leave.objects.create(
            employee=self.emp, leave_type="casual", start_date=date(2027, 6, 5),
            end_date=date(2027, 6, 6), status=Leave.Status.PENDING,
        )
        resp = self.client.get("/api/v1/reports/leaves/?date_from=2027-01-01&date_to=2027-03-01")
        total = sum(r["count"] for r in resp.data["results"])
        self.assertEqual(total, 1)

    def test_malformed_date_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/reports/leaves/?date_from=not-a-date")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_department_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/reports/leaves/?department=abc")
        self.assertEqual(resp.status_code, 400)


class PayrollReportTests(APITestCase):
    """The one that resolves ADR 0002's flagged limitation: net_salary
    isn't a stored column, so this exercises the duplicated Sum()
    expression path instead of Payroll.net_salary directly."""

    def setUp(self):
        self.admin = _make_admin()
        self.dept = Department.objects.create(name="Eng", budget=1000)
        self.emp1, _ = _make_employee_with_user("E3", "e3@test.com", self.dept)
        self.emp2, _ = _make_employee_with_user("E4", "e4@test.com", self.dept)
        self.period = PayrollPeriod.objects.create(
            month=1, year=2099, start_date=date(2099, 1, 1), end_date=date(2099, 1, 31)
        )
        self.client.force_authenticate(self.admin)

    def test_gross_deductions_net_totals_match_manual_sum(self):
        Payroll.objects.create(
            employee=self.emp1, period=self.period, basic_salary=50000,
            bonus=5000, tax=4000,
        )
        Payroll.objects.create(
            employee=self.emp2, period=self.period, basic_salary=60000,
            housing_allowance=2000, tax=6000, pension=1000,
        )
        resp = self.client.get("/api/v1/reports/payroll/")
        row = resp.data["results"][0]
        # gross = (50000+5000) + (60000+2000) = 117000
        self.assertEqual(row["gross_total"], "117000.00")
        # deductions = 4000 + (6000+1000) = 11000
        self.assertEqual(row["deductions_total"], "11000.00")
        self.assertEqual(row["net_total"], "106000.00")
        self.assertEqual(row["employee_count"], 2)

    def test_filter_by_year_and_month(self):
        Payroll.objects.create(employee=self.emp1, period=self.period, basic_salary=50000)
        other_period = PayrollPeriod.objects.create(
            month=2, year=2099, start_date=date(2099, 2, 1), end_date=date(2099, 2, 28)
        )
        Payroll.objects.create(employee=self.emp2, period=other_period, basic_salary=60000)

        resp = self.client.get("/api/v1/reports/payroll/?year=2099&month=1")
        row = resp.data["results"][0]
        self.assertEqual(row["employee_count"], 1)

    def test_non_numeric_year_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/reports/payroll/?year=abc")
        self.assertEqual(resp.status_code, 400)

    def test_report_works_with_zero_payroll_rows(self):
        """Regression guard for the exact class of bug already found
        twice in this project: an aggregate query over an empty
        queryset should return zeros, not crash on None arithmetic."""
        resp = self.client.get("/api/v1/reports/payroll/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["results"], [])


class DashboardSummaryAPITests(APITestCase):
    def setUp(self):
        self.admin = _make_admin()
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )
        self.dept = Department.objects.create(name="Eng", budget=1000)
        self.emp, self.emp_user = _make_employee_with_user("E5", "e5@test.com", self.dept)

    def test_admin_gets_admin_shaped_summary(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/dashboard/summary/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["role"], "admin")
        self.assertIn("total_employees", resp.data)
        self.assertIn("department_distribution", resp.data)
        self.assertIn("recent_activity", resp.data)

    def test_hr_gets_hr_shaped_summary(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.get("/api/v1/dashboard/summary/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["role"], "hr")
        self.assertIn("pending_leave_requests", resp.data)
        self.assertIn("todays_attendance", resp.data)

    def test_employee_gets_employee_shaped_summary(self):
        self.client.force_authenticate(self.emp_user)
        resp = self.client.get("/api/v1/dashboard/summary/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["role"], "employee")
        self.assertIn("leave_balances", resp.data)
        self.assertIn("today_attendance", resp.data)
        # Confirming employee doesn't see org-wide fields
        self.assertNotIn("total_employees", resp.data)

    def test_unauthenticated_cannot_access_dashboard(self):
        resp = self.client.get("/api/v1/dashboard/summary/")
        self.assertEqual(resp.status_code, 401)

    def test_employee_sees_own_leave_balance_in_summary(self):
        from apps.leaves.models import LeaveBalance

        LeaveBalance.objects.create(
            employee=self.emp, leave_type="casual", year=date.today().year,
            allocated_days=10, used_days=3,
        )
        self.client.force_authenticate(self.emp_user)
        resp = self.client.get("/api/v1/dashboard/summary/")
        balance = resp.data["leave_balances"][0]
        self.assertEqual(balance["remaining"], "7.0")
