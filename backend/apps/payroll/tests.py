from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification

from .models import Payroll, PayrollPeriod

User = get_user_model()


def _make_employee_with_user(code, email, salary=50000, status=Employee.Status.ACTIVE, department=None):
    employee = Employee.objects.create(
        employee_code=code,
        name=f"Test {code}",
        email=email,
        department=department,
        date_of_joining=date(2024, 1, 1),
        salary=salary,
        status=status,
    )
    user = User.objects.create_user(
        username=code, email=email, password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE, employee=employee
    )
    return employee, user


def _make_admin(email="admin@test.com"):
    return User.objects.create_user(
        username="admin", email=email, password="Xk9#mQp2vR7z", role=User.Role.ADMIN
    )


def _make_hr(email="hr@test.com"):
    return User.objects.create_user(
        username="hr", email=email, password="Xk9#mQp2vR7z", role=User.Role.HR
    )


class PayrollModelTests(APITestCase):
    """Money-calculation correctness — the single most embarrassing place
    for a bug per the project's own testing priorities."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, _ = _make_employee_with_user(
            "EMP001", "e1@test.com", salary=50000, department=self.dept
        )
        self.period = PayrollPeriod.objects.create(
            month=1, year=2027, start_date=date(2027, 1, 1), end_date=date(2027, 1, 31)
        )

    def test_gross_salary_sums_all_earnings_components(self):
        payroll = Payroll.objects.create(
            employee=self.employee,
            period=self.period,
            basic_salary=Decimal("50000"),
            housing_allowance=Decimal("5000"),
            transport_allowance=Decimal("2000"),
            medical_allowance=Decimal("1000"),
            bonus=Decimal("3000"),
            overtime_pay=Decimal("500"),
        )
        self.assertEqual(payroll.gross_salary, Decimal("61500"))

    def test_net_salary_is_gross_minus_deductions(self):
        payroll = Payroll.objects.create(
            employee=self.employee,
            period=self.period,
            basic_salary=Decimal("50000"),
            housing_allowance=Decimal("5000"),
            tax=Decimal("4000"),
            pension=Decimal("2000"),
            other_deductions=Decimal("500"),
        )
        # gross = 55000, deductions = 6500
        self.assertEqual(payroll.total_deductions, Decimal("6500"))
        self.assertEqual(payroll.net_salary, Decimal("48500"))

    def test_net_salary_with_zero_deductions_equals_gross(self):
        payroll = Payroll.objects.create(
            employee=self.employee, period=self.period, basic_salary=Decimal("30000")
        )
        self.assertEqual(payroll.net_salary, payroll.gross_salary)

    def test_net_salary_is_not_a_stored_field(self):
        """Guards the design decision itself: net_salary must be derived,
        never a column that could silently drift from its inputs."""
        self.assertNotIn("net_salary", [f.name for f in Payroll._meta.get_fields()])

    def test_unique_together_employee_period(self):
        Payroll.objects.create(employee=self.employee, period=self.period, basic_salary=1000)
        with self.assertRaises(Exception):
            Payroll.objects.create(employee=self.employee, period=self.period, basic_salary=2000)


class PayrollPeriodWorkflowAPITests(APITestCase):
    """draft -> processing -> processed -> paid, plus the RBAC matrix row
    'Generate payroll: Admin Yes, HR Yes, Employee No'."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user(
            "EMP001", "e1@test.com", salary=50000, department=self.dept
        )
        self.emp2, self.user2 = _make_employee_with_user(
            "EMP002", "e2@test.com", salary=60000, department=self.dept
        )
        self.inactive_emp, _ = _make_employee_with_user(
            "EMP003", "e3@test.com", salary=40000, status=Employee.Status.INACTIVE, department=self.dept
        )
        self.admin = _make_admin()
        self.hr = _make_hr()

    def _create_period(self, user):
        self.client.force_authenticate(user)
        resp = self.client.post(
            "/api/v1/payroll/periods/",
            {"month": 3, "year": 2027, "start_date": "2027-03-01", "end_date": "2027-03-31"},
            format="json",
        )
        return resp

    def test_employee_cannot_create_period(self):
        resp = self._create_period(self.user1)
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_create_period(self):
        resp = self._create_period(self.admin)
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["status"], PayrollPeriod.Status.DRAFT)

    def test_hr_can_create_period(self):
        resp = self._create_period(self.hr)
        self.assertEqual(resp.status_code, 201)

    def test_generate_creates_rows_only_for_active_employees(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.hr)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["rows_created"], 2)  # not the inactive one
        self.assertEqual(
            set(Payroll.objects.filter(period=period).values_list("employee_id", flat=True)),
            {self.emp1.id, self.emp2.id},
        )

    def test_generate_seeds_basic_salary_from_employee_salary(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        row = Payroll.objects.get(period=period, employee=self.emp1)
        self.assertEqual(row.basic_salary, self.emp1.salary)

    def test_generate_moves_draft_to_processing(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        period.refresh_from_db()
        self.assertEqual(period.status, PayrollPeriod.Status.PROCESSING)

    def test_generate_is_idempotent_no_duplicate_rows(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        second = self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.assertEqual(second.data["rows_created"], 0)
        self.assertEqual(Payroll.objects.filter(period=period).count(), 2)

    def test_employee_cannot_generate(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.user1)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.assertEqual(resp.status_code, 403)

    def test_process_requires_rows_to_exist(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        self.assertEqual(resp.status_code, 400)

    def test_process_requires_processing_status_not_draft(self):
        """Calling process() before generate() should fail cleanly rather
        than silently 'processing' zero rows."""
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        self.assertEqual(resp.status_code, 400)
        period.refresh_from_db()
        self.assertEqual(period.status, PayrollPeriod.Status.DRAFT)

    def test_process_sets_processed_by_and_processed_at(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.hr)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        self.assertEqual(resp.status_code, 200)
        period.refresh_from_db()
        self.assertEqual(period.status, PayrollPeriod.Status.PROCESSED)
        self.assertEqual(period.processed_by, self.hr)
        self.assertIsNotNone(period.processed_at)

    def test_process_notifies_affected_employees(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        self.assertTrue(
            Notification.objects.filter(
                user=self.user1, notification_type=Notification.NotificationType.PAYROLL_PROCESSED
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                user=self.user2, notification_type=Notification.NotificationType.PAYROLL_PROCESSED
            ).exists()
        )

    def test_cannot_generate_on_processed_period(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.assertEqual(resp.status_code, 400)

    def test_mark_paid_requires_processed_status(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/mark-paid/")
        self.assertEqual(resp.status_code, 400)

    def test_mark_paid_from_processed_succeeds(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.client.post(f"/api/v1/payroll/periods/{period.id}/process/")
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/mark-paid/")
        self.assertEqual(resp.status_code, 200)
        period.refresh_from_db()
        self.assertEqual(period.status, PayrollPeriod.Status.PAID)

    def test_employee_cannot_mark_paid(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30),
            status=PayrollPeriod.Status.PROCESSED,
        )
        self.client.force_authenticate(self.user1)
        resp = self.client.post(f"/api/v1/payroll/periods/{period.id}/mark-paid/")
        self.assertEqual(resp.status_code, 403)

    def test_hr_cannot_delete_period(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.hr)
        resp = self.client.delete(f"/api/v1/payroll/periods/{period.id}/")
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_delete_draft_period(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30)
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/payroll/periods/{period.id}/")
        self.assertEqual(resp.status_code, 204)

    def test_admin_cannot_delete_non_draft_period(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30),
            status=PayrollPeriod.Status.PROCESSING,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/payroll/periods/{period.id}/")
        self.assertEqual(resp.status_code, 400)

    def test_cannot_edit_period_dates_once_not_draft(self):
        period = PayrollPeriod.objects.create(
            month=4, year=2027, start_date=date(2027, 4, 1), end_date=date(2027, 4, 30),
            status=PayrollPeriod.Status.PROCESSING,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(f"/api/v1/payroll/periods/{period.id}/", {"month": 5}, format="json")
        self.assertEqual(resp.status_code, 400)


class PayrollRowAccessAPITests(APITestCase):
    """RBAC matrix row: 'View payroll: Admin All, HR All, Employee Own
    only', plus the Admin-only manual-correction path."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user(
            "EMP001", "e1@test.com", salary=50000, department=self.dept
        )
        self.emp2, self.user2 = _make_employee_with_user(
            "EMP002", "e2@test.com", salary=60000, department=self.dept
        )
        self.admin = _make_admin()
        self.hr = _make_hr()
        self.period = PayrollPeriod.objects.create(
            month=5, year=2027, start_date=date(2027, 5, 1), end_date=date(2027, 5, 31),
            status=PayrollPeriod.Status.PROCESSING,
        )
        self.row1 = Payroll.objects.create(employee=self.emp1, period=self.period, basic_salary=50000)
        self.row2 = Payroll.objects.create(employee=self.emp2, period=self.period, basic_salary=60000)

    def test_employee_cannot_list_all_payroll(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/payroll/")
        self.assertEqual(resp.status_code, 403)

    def test_employee_me_returns_only_own_finalized_rows(self):
        self.period.status = PayrollPeriod.Status.PROCESSED
        self.period.save(update_fields=["status"])
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/payroll/me/")
        self.assertEqual(resp.status_code, 200)
        ids = [row["id"] for row in resp.data["results"]]
        self.assertEqual(ids, [self.row1.id])

    def test_employee_cannot_see_unfinalized_processing_or_draft_rows(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/payroll/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["results"], [])
        detail = self.client.get(f"/api/v1/payroll/{self.row1.id}/")
        self.assertEqual(detail.status_code, 404)

    def test_employee_cannot_retrieve_another_employees_row(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/payroll/{self.row2.id}/")
        self.assertEqual(resp.status_code, 404)  # scoped out of queryset, not merely forbidden

    def test_admin_can_list_all_payroll(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/payroll/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 2)

    def test_hr_can_list_all_payroll(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.get("/api/v1/payroll/")
        self.assertEqual(resp.status_code, 200)

    def test_hr_cannot_manually_edit_a_row(self):
        """HR gets 'generate payroll' (batch) per the matrix, not
        'manually edit any employee's payroll figure' — that's narrower,
        Admin-only, same reasoning as the module docstring."""
        self.client.force_authenticate(self.hr)
        resp = self.client.patch(f"/api/v1/payroll/{self.row1.id}/", {"bonus": "500"}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_manually_edit_a_row_while_processing(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(f"/api/v1/payroll/{self.row1.id}/", {"bonus": "500"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(Decimal(resp.data["bonus"]), Decimal("500"))

    def test_admin_cannot_edit_a_row_once_period_processed(self):
        self.period.status = PayrollPeriod.Status.PROCESSED
        self.period.save(update_fields=["status"])
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(f"/api/v1/payroll/{self.row1.id}/", {"bonus": "500"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_employee_cannot_edit_own_row(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.patch(f"/api/v1/payroll/{self.row1.id}/", {"bonus": "500"}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_admin_cannot_bypass_lock_by_patching_period(self):
        self.period.status = PayrollPeriod.Status.PROCESSED
        self.period.save(update_fields=["status"])
        other_period = PayrollPeriod.objects.create(
            month=8, year=2027, start_date=date(2027, 8, 1), end_date=date(2027, 8, 31),
            status=PayrollPeriod.Status.PROCESSING,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(
            f"/api/v1/payroll/{self.row1.id}/",
            {"period": other_period.id, "bonus": "99999"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.row1.refresh_from_db()
        self.assertEqual(self.row1.period_id, self.period.id)
        self.assertEqual(self.row1.bonus, Decimal("0.00"))

    def test_admin_cannot_delete_row_in_processed_or_paid_period(self):
        self.period.status = PayrollPeriod.Status.PROCESSED
        self.period.save(update_fields=["status"])
        self.client.force_authenticate(self.admin)
        resp = self.client.delete(f"/api/v1/payroll/{self.row1.id}/")
        self.assertEqual(resp.status_code, 400)
        self.assertTrue(Payroll.objects.filter(pk=self.row1.id).exists())

    def test_admin_cannot_create_row_in_draft_period(self):
        draft_period = PayrollPeriod.objects.create(
            month=9, year=2027, start_date=date(2027, 9, 1), end_date=date(2027, 9, 30),
            status=PayrollPeriod.Status.DRAFT,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/v1/payroll/",
            {"employee": self.emp1.id, "period": draft_period.id, "basic_salary": "50000"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_negative_monetary_values_rejected(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(
            f"/api/v1/payroll/{self.row1.id}/",
            {"tax": "-100.00"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_hr_and_employee_cannot_delete_payroll_row(self):
        self.client.force_authenticate(self.hr)
        self.assertEqual(self.client.delete(f"/api/v1/payroll/{self.row1.id}/").status_code, 403)
        self.client.force_authenticate(self.user1)
        self.assertEqual(self.client.delete(f"/api/v1/payroll/{self.row1.id}/").status_code, 403)

    def test_employee_cannot_list_or_delete_periods(self):
        self.client.force_authenticate(self.user1)
        self.assertEqual(self.client.get("/api/v1/payroll/periods/").status_code, 403)
        self.assertEqual(self.client.delete(f"/api/v1/payroll/periods/{self.period.id}/").status_code, 403)

    def test_patch_draft_period_validates_month_and_dates(self):
        draft = PayrollPeriod.objects.create(
            month=10, year=2027, start_date=date(2027, 10, 1), end_date=date(2027, 10, 31),
        )
        self.client.force_authenticate(self.admin)
        bad_month = self.client.patch(f"/api/v1/payroll/periods/{draft.id}/", {"month": 13}, format="json")
        self.assertEqual(bad_month.status_code, 400)
        bad_dates = self.client.patch(
            f"/api/v1/payroll/periods/{draft.id}/",
            {"start_date": "2027-10-20", "end_date": "2027-10-10"},
            format="json",
        )
        self.assertEqual(bad_dates.status_code, 400)

    def test_generate_with_no_active_employees_stays_draft(self):
        Employee.objects.all().update(status=Employee.Status.INACTIVE)
        draft = PayrollPeriod.objects.create(
            month=11, year=2027, start_date=date(2027, 11, 1), end_date=date(2027, 11, 30),
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(f"/api/v1/payroll/periods/{draft.id}/generate/")
        self.assertEqual(resp.status_code, 400)
        draft.refresh_from_db()
        self.assertEqual(draft.status, PayrollPeriod.Status.DRAFT)


class PayrollFilterAPITests(APITestCase):
    """Query-param filtering, including the non-numeric-param 500 bug
    caught during the Phase 5 QA pass on leaves/attendance — regression-
    tested here up front since payroll's filters take the same shape."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, _ = _make_employee_with_user("EMP001", "e1@test.com", salary=50000, department=self.dept)
        self.admin = _make_admin()
        self.period = PayrollPeriod.objects.create(
            month=6, year=2027, start_date=date(2027, 6, 1), end_date=date(2027, 6, 30)
        )
        Payroll.objects.create(employee=self.emp1, period=self.period, basic_salary=50000)
        self.client.force_authenticate(self.admin)

    def test_filter_by_valid_employee_id(self):
        resp = self.client.get(f"/api/v1/payroll/?employee={self.emp1.id}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_filter_by_non_numeric_employee_id_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/payroll/?employee=abc")
        self.assertEqual(resp.status_code, 400)

    def test_filter_by_non_numeric_period_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/payroll/?period=xyz")
        self.assertEqual(resp.status_code, 400)

    def test_filter_by_year_and_month(self):
        resp = self.client.get("/api/v1/payroll/?year=2027&month=6")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)


class PayslipPDFAPITests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user(
            "EMP001", "e1@test.com", salary=50000, department=self.dept
        )
        self.emp2, self.user2 = _make_employee_with_user(
            "EMP002", "e2@test.com", salary=60000, department=self.dept
        )
        self.admin = _make_admin()
        self.period = PayrollPeriod.objects.create(
            month=7, year=2027, start_date=date(2027, 7, 1), end_date=date(2027, 7, 31),
            status=PayrollPeriod.Status.PROCESSED,
        )
        self.row1 = Payroll.objects.create(employee=self.emp1, period=self.period, basic_salary=50000)
        self.row2 = Payroll.objects.create(employee=self.emp2, period=self.period, basic_salary=60000)

    def test_employee_can_download_own_payslip(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/payroll/{self.row1.id}/slip/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "application/pdf")
        self.assertTrue(resp.content.startswith(b"%PDF"))

    def test_employee_cannot_download_others_payslip(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/payroll/{self.row2.id}/slip/")
        self.assertEqual(resp.status_code, 404)

    def test_admin_can_download_any_payslip(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get(f"/api/v1/payroll/{self.row1.id}/slip/")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.content.startswith(b"%PDF"))

    def test_employee_cannot_download_payslip_for_processing_period(self):
        draft_period = PayrollPeriod.objects.create(
            month=12, year=2027, start_date=date(2027, 12, 1), end_date=date(2027, 12, 31),
            status=PayrollPeriod.Status.PROCESSING,
        )
        unfinalized = Payroll.objects.create(employee=self.emp1, period=draft_period, basic_salary=50000)
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/payroll/{unfinalized.id}/slip/")
        self.assertEqual(resp.status_code, 404)

    def test_payslip_inline_vs_attachment_disposition_and_anomaly_flags(self):
        self.client.force_authenticate(self.admin)
        default_resp = self.client.get(f"/api/v1/payroll/{self.row1.id}/slip/")
        self.assertEqual(default_resp.status_code, 200)
        self.assertTrue(default_resp["Content-Disposition"].startswith("attachment; filename="))

        inline_resp = self.client.get(f"/api/v1/payroll/{self.row1.id}/slip/?inline=1")
        self.assertEqual(inline_resp.status_code, 200)
        self.assertTrue(inline_resp["Content-Disposition"].startswith("inline; filename="))

        normal_detail = self.client.get(f"/api/v1/payroll/{self.row1.id}/")
        self.assertEqual(normal_detail.status_code, 200)
        self.assertFalse(normal_detail.data["is_flagged"])
        self.assertIsNone(normal_detail.data["flag_reason"])

        Payroll.objects.filter(pk=self.row1.pk).update(overtime_pay=Decimal("600.00"))
        flagged_detail = self.client.get(f"/api/v1/payroll/{self.row1.id}/")
        self.assertEqual(flagged_detail.status_code, 200)
        self.assertTrue(flagged_detail.data["is_flagged"])
        self.assertIn("600.00", flagged_detail.data["flag_reason"])
