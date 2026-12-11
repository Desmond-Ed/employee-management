import csv
import io
from datetime import date, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.attendance.models import Attendance
from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod
from apps.performance.models import PerformanceReview
from apps.reports.services import render_csv_response

User = get_user_model()


def _make_employee_with_user(
    code,
    email,
    department=None,
    salary=Decimal("50000.00"),
    status=Employee.Status.ACTIVE,
    name=None,
):
    employee = Employee.objects.create(
        employee_code=code,
        name=name or f"Employee {code}",
        email=email,
        department=department,
        designation="Engineer",
        date_of_joining=date(2024, 1, 15),
        salary=salary,
        status=status,
    )
    user = User.objects.create_user(
        username=code,
        email=email,
        password="Xk9#mQp2vR7z",
        role=User.Role.EMPLOYEE,
        employee=employee,
    )
    return employee, user


class ReportsAndDashboardTests(APITestCase):
    def setUp(self):
        self.eng = Department.objects.create(name="Engineering", budget=Decimal("200000.00"))
        self.sales = Department.objects.create(name="Sales", budget=Decimal("100000.00"))

        self.emp1, self.user1 = _make_employee_with_user(
            "EMP001", "emp1@test.com", department=self.eng, salary=Decimal("60000.00")
        )
        self.emp2, self.user2 = _make_employee_with_user(
            "EMP002",
            "emp2@test.com",
            department=self.sales,
            salary=Decimal("40000.00"),
            status=Employee.Status.INACTIVE,
        )
        self.unlinked_emp = User.objects.create_user(
            username="unlinked",
            email="unlinked@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.EMPLOYEE,
        )
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )

        self.today = timezone.localdate()

        # Attendance: today + another day this month
        Attendance.objects.create(
            employee=self.emp1,
            date=self.today,
            check_in=time(9, 0),
            check_out=time(17, 0),
            status=Attendance.Status.PRESENT,
        )
        Attendance.objects.create(
            employee=self.emp2,
            date=self.today,
            status=Attendance.Status.ABSENT,
        )
        yesterday = self.today - timedelta(days=1)
        if yesterday.month == self.today.month:
            Attendance.objects.create(
                employee=self.emp1,
                date=yesterday,
                check_in=time(9, 0),
                check_out=time(18, 30),
                status=Attendance.Status.PRESENT,
            )

        # Leaves & balances
        LeaveBalance.objects.create(
            employee=self.emp1,
            leave_type=Leave.LeaveType.CASUAL,
            year=self.today.year,
            allocated_days=Decimal("12.0"),
            used_days=Decimal("2.0"),
        )
        LeaveBalance.objects.create(
            employee=self.emp2,
            leave_type=Leave.LeaveType.SICK,
            year=self.today.year,
            allocated_days=Decimal("10.0"),
            used_days=Decimal("1.0"),
        )
        Leave.objects.create(
            employee=self.emp1,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=self.today,
            end_date=self.today + timedelta(days=1),
            status=Leave.Status.PENDING,
        )
        Leave.objects.create(
            employee=self.emp2,
            leave_type=Leave.LeaveType.SICK,
            start_date=self.today,
            end_date=self.today,
            status=Leave.Status.APPROVED,
            approved_by=self.admin,
            decided_on=timezone.now(),
        )

        # Payroll: one PROCESSED period and a newer DRAFT period (must be hidden from employee)
        self.processed_period = PayrollPeriod.objects.create(
            month=1,
            year=2026,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 1, 31),
            status=PayrollPeriod.Status.PROCESSED,
            processed_by=self.admin,
        )
        self.draft_period = PayrollPeriod.objects.create(
            month=2,
            year=2026,
            start_date=date(2026, 2, 1),
            end_date=date(2026, 2, 28),
            status=PayrollPeriod.Status.DRAFT,
        )
        self.p1_processed = Payroll.objects.create(
            employee=self.emp1,
            period=self.processed_period,
            basic_salary=Decimal("50000.00"),
            housing_allowance=Decimal("5000.00"),
            bonus=Decimal("2000.00"),
            tax=Decimal("4000.00"),
            pension=Decimal("1000.00"),
        )  # gross=57000, deductions=5000, net=52000
        self.p2_processed = Payroll.objects.create(
            employee=self.emp2,
            period=self.processed_period,
            basic_salary=Decimal("30000.00"),
            tax=Decimal("2000.00"),
        )  # gross=30000, deductions=2000, net=28000
        Payroll.objects.create(
            employee=self.emp1,
            period=self.draft_period,
            basic_salary=Decimal("99999.00"),
        )

        # Performance reviews & notifications
        PerformanceReview.objects.create(
            employee=self.emp1,
            reviewer=self.hr,
            review_period="2026-Q1",
            review_date=date(2026, 3, 31),
            rating=4,
            status=PerformanceReview.Status.SUBMITTED,
        )
        PerformanceReview.objects.create(
            employee=self.emp2,
            reviewer=self.admin,
            review_period="2026-Q1",
            review_date=date(2026, 3, 31),
            rating=5,
            status=PerformanceReview.Status.ACKNOWLEDGED,
        )
        Notification.objects.create(
            user=self.user1,
            message="Unread 1",
            notification_type=Notification.NotificationType.PERFORMANCE_REVIEW,
            is_read=False,
        )
        Notification.objects.create(
            user=self.user1,
            message="Read 1",
            notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
            is_read=True,
        )
        Notification.objects.create(
            user=self.user2,
            message="Other user unread",
            notification_type=Notification.NotificationType.LEAVE_APPROVED,
            is_read=False,
        )

    # ------------------------------------------------------------------
    # Dashboard summary tests
    # ------------------------------------------------------------------

    def test_dashboard_summary_requires_auth(self):
        resp = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(resp.status_code, 401)

    def test_dashboard_summary_admin_and_hr_org_metrics(self):
        for user in (self.admin, self.hr):
            self.client.force_authenticate(user)
            resp = self.client.get("/api/v1/reports/dashboard-summary/")
            self.assertEqual(resp.status_code, 200)

            data = resp.data
            self.assertEqual(data["employees"], {"total": 2, "active": 1, "inactive": 1})
            self.assertEqual(data["departments"], {"total": 2})
            self.assertEqual(
                data["attendance_today"],
                {"present": 1, "absent": 1, "half_day": 0, "leave": 0},
            )
            self.assertEqual(data["leaves"], {"pending": 1, "approved_this_month": 1})
            self.assertEqual(data["payroll"]["latest_period"]["id"], self.processed_period.id)
            self.assertEqual(data["payroll"]["latest_period"]["label"], "January 2026")
            self.assertEqual(Decimal(data["payroll"]["total_net_payroll"]), Decimal("80000.00"))
            self.assertEqual(data["performance"]["total_reviews"], 2)
            self.assertEqual(data["performance"]["average_rating"], 4.5)

    def test_dashboard_summary_employee_only_own_records_and_no_draft_payroll(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(resp.status_code, 200)

        data = resp.data
        self.assertTrue(data["linked"])
        self.assertNotIn("employees", data)
        self.assertNotIn("departments", data)
        self.assertNotIn("attendance_today", data)

        self.assertEqual(data["employee"]["employee_code"], "EMP001")
        self.assertEqual(data["employee"]["department"], "Engineering")
        self.assertTrue(data["attendance_this_month"]["checked_in_today"])
        self.assertTrue(data["attendance_this_month"]["checked_out_today"])
        self.assertEqual(len(data["leave_balances"]), 1)
        self.assertEqual(data["leave_balances"][0]["leave_type"], "casual")
        self.assertEqual(Decimal(data["leave_balances"][0]["remaining_days"]), Decimal("10.0"))

        # Must expose processed payroll (52000), never draft payroll (99999)
        self.assertEqual(data["latest_payroll"]["id"], self.p1_processed.id)
        self.assertEqual(data["latest_payroll"]["period_status"], PayrollPeriod.Status.PROCESSED)
        self.assertEqual(Decimal(data["latest_payroll"]["net_salary"]), Decimal("52000.00"))

        self.assertEqual(data["unread_notifications"], 1)
        self.assertEqual(data["pending_acknowledgements"], 1)

    def test_dashboard_summary_employee_hides_draft_and_processing_payroll(self):
        # Remove processed payroll for emp1 so only draft remains
        self.p1_processed.delete()
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.data["latest_payroll"])

        # Also verify PROCESSING payroll is hidden from Employee
        self.draft_period.status = PayrollPeriod.Status.PROCESSING
        self.draft_period.save(update_fields=["status"])
        resp_processing = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(resp_processing.status_code, 200)
        self.assertIsNone(resp_processing.data["latest_payroll"])

    def test_dashboard_summary_unlinked_employee(self):
        self.client.force_authenticate(self.unlinked_emp)
        resp = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data, {"linked": False})

    # ------------------------------------------------------------------
    # Report endpoints: RBAC (Employee -> 403, Admin/HR -> 200)
    # ------------------------------------------------------------------

    def test_report_endpoints_require_auth(self):
        for endpoint in ("employees", "attendance", "leaves", "payroll"):
            resp = self.client.get(f"/api/v1/reports/{endpoint}/")
            self.assertEqual(resp.status_code, 401)

    def test_employee_gets_403_on_all_reports_json_and_csv(self):
        self.client.force_authenticate(self.user1)
        for endpoint in ("employees", "attendance", "leaves", "payroll"):
            resp_json = self.client.get(f"/api/v1/reports/{endpoint}/")
            self.assertEqual(resp_json.status_code, 403)
            resp_csv = self.client.get(f"/api/v1/reports/{endpoint}/?export=csv")
            self.assertEqual(resp_csv.status_code, 403)

    def test_employees_report_json_csv_and_filters(self):
        for user in (self.admin, self.hr):
            self.client.force_authenticate(user)
            resp = self.client.get("/api/v1/reports/employees/")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.data["count"], 2)

            filtered = self.client.get(
                f"/api/v1/reports/employees/?department={self.eng.id}&status=active"
            )
            self.assertEqual(filtered.status_code, 200)
            self.assertEqual(filtered.data["count"], 1)
            self.assertEqual(filtered.data["results"][0]["employee_code"], "EMP001")

            csv_resp = self.client.get("/api/v1/reports/employees/?export=csv")
            self.assertEqual(csv_resp.status_code, 200)
            self.assertEqual(csv_resp["Content-Type"], "text/csv")
            self.assertIn("attachment; filename=", csv_resp["Content-Disposition"])
            parsed = list(csv.reader(io.StringIO(csv_resp.content.decode("utf-8"))))
            self.assertEqual(parsed[0][0], "employee_code")
            self.assertEqual(len(parsed), 3)

    def test_attendance_report_json_and_csv(self):
        self.client.force_authenticate(self.admin)
        url = f"/api/v1/reports/attendance/?month={self.today.month}&year={self.today.year}"
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 2)

        csv_resp = self.client.get(f"{url}&export=csv")
        self.assertEqual(csv_resp.status_code, 200)
        self.assertEqual(csv_resp["Content-Type"], "text/csv")
        parsed = list(csv.reader(io.StringIO(csv_resp.content.decode("utf-8"))))
        self.assertIn("total_working_hours", parsed[0])
        self.assertEqual(len(parsed), 3)

    def test_leaves_report_json_csv_and_filters(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.get(
            f"/api/v1/reports/leaves/?year={self.today.year}&status=approved&leave_type=sick"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)
        self.assertEqual(resp.data["results"][0]["employee_code"], "EMP002")

        csv_resp = self.client.get("/api/v1/reports/leaves/?export=csv")
        self.assertEqual(csv_resp.status_code, 200)
        self.assertEqual(csv_resp["Content-Type"], "text/csv")
        parsed = list(csv.reader(io.StringIO(csv_resp.content.decode("utf-8"))))
        self.assertIn("days_requested", parsed[0])
        self.assertEqual(len(parsed), 3)

    def test_payroll_report_json_and_csv_computed_net_salary(self):
        for user in (self.admin, self.hr):
            self.client.force_authenticate(user)
            url = f"/api/v1/reports/payroll/?period={self.processed_period.id}"
            resp = self.client.get(url)
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.data["count"], 2)
            row1 = resp.data["results"][0]
            self.assertEqual(row1["employee_code"], "EMP001")
            self.assertEqual(row1["gross_salary"], "57000.00")
            self.assertEqual(row1["total_deductions"], "5000.00")
            self.assertEqual(row1["net_salary"], "52000.00")

            csv_resp = self.client.get(f"{url}&export=csv")
            self.assertEqual(csv_resp.status_code, 200)
            self.assertEqual(csv_resp["Content-Type"], "text/csv")
            parsed = list(csv.reader(io.StringIO(csv_resp.content.decode("utf-8"))))
            headers = parsed[0]
            self.assertIn("gross_salary", headers)
            self.assertIn("total_deductions", headers)
            self.assertIn("net_salary", headers)
            net_idx = headers.index("net_salary")
            self.assertEqual(parsed[1][net_idx], "52000.00")
            self.assertEqual(parsed[2][net_idx], "28000.00")

    # ------------------------------------------------------------------
    # Malformed query params -> 400
    # ------------------------------------------------------------------

    def test_malformed_query_params_return_400(self):
        self.client.force_authenticate(self.admin)
        bad_urls = [
            "/api/v1/reports/employees/?department=abc",
            "/api/v1/reports/employees/?department=0",
            "/api/v1/reports/employees/?department=-1",
            "/api/v1/reports/employees/?department=99999999999999999999",
            "/api/v1/reports/employees/?department=\u0662",
            "/api/v1/reports/employees/?department=1_0",
            "/api/v1/reports/employees/?status=bogus",
            "/api/v1/reports/attendance/?month=abc",
            "/api/v1/reports/attendance/?month=0",
            "/api/v1/reports/attendance/?month=-1",
            "/api/v1/reports/attendance/?month=13",
            "/api/v1/reports/attendance/?month=\u0662",
            "/api/v1/reports/attendance/?year=0",
            "/api/v1/reports/attendance/?year=10000",
            "/api/v1/reports/attendance/?department=abc",
            "/api/v1/reports/attendance/?department=99999999999999999999",
            "/api/v1/reports/leaves/?year=abc",
            "/api/v1/reports/leaves/?year=0",
            "/api/v1/reports/leaves/?year=-1",
            "/api/v1/reports/leaves/?status=bogus",
            "/api/v1/reports/leaves/?leave_type=bogus",
            "/api/v1/reports/payroll/?period=xyz",
            "/api/v1/reports/payroll/?period=-1",
            "/api/v1/reports/payroll/?period=99999999999999999999",
            "/api/v1/reports/payroll/?period=\u0662",
            "/api/v1/reports/payroll/?year=0",
            "/api/v1/reports/payroll/?month=15",
        ]
        for url in bad_urls:
            resp = self.client.get(url)
            self.assertEqual(resp.status_code, 400, f"Expected 400 for {url}, got {resp.status_code}")

    # ------------------------------------------------------------------
    # CSV formula injection sanitization
    # ------------------------------------------------------------------

    def test_csv_formula_injection_sanitization(self):
        resp = render_csv_response(
            "test.csv",
            ["formula", "plus", "minus_expr", "at", "tab", "cr", "negative_num"],
            [
                {
                    "formula": "=CMD('calc')",
                    "plus": "+1+1",
                    "minus_expr": "-1+1",
                    "at": "@SUM(A1:A2)",
                    "tab": "\t=1+1",
                    "cr": "\r=1+1",
                    "negative_num": "-100.00",
                }
            ],
        )
        rows = list(csv.reader(io.StringIO(resp.content.decode("utf-8"))))
        self.assertEqual(rows[1][0], "'=CMD('calc')")
        self.assertEqual(rows[1][1], "'+1+1")
        self.assertEqual(rows[1][2], "'-1+1")
        self.assertEqual(rows[1][3], "'@SUM(A1:A2)")
        self.assertEqual(rows[1][4], "'\t=1+1")
        self.assertEqual(rows[1][5], "'\r=1+1")
        self.assertEqual(rows[1][6], "-100.00")

    def test_executive_dashboard_addons_exposed_to_admin_hr_and_hidden_from_employee(self):
        emp_out = Employee.objects.create(
            employee_code="EMP099",
            name="Out Today",
            email="outtoday@test.com",
            department=self.eng,
            designation="QA Lead",
            date_of_joining=date(2025, 1, 1),
            salary=Decimal("40000.00"),
            status=Employee.Status.ACTIVE,
        )
        Leave.objects.create(
            employee=emp_out,
            leave_type=Leave.LeaveType.PAID,
            start_date=self.today,
            end_date=self.today,
            status=Leave.Status.APPROVED,
        )
        for user in (self.admin, self.hr):
            self.client.force_authenticate(user)
            resp = self.client.get("/api/v1/reports/dashboard-summary/")
            self.assertEqual(resp.status_code, 200)
            self.assertIn("department_headcount", resp.data)
            self.assertIn("who_is_out_today", resp.data)
            self.assertIn("pending_approvals", resp.data)
            self.assertTrue(
                any(item["department_name"] == "Engineering" for item in resp.data["department_headcount"])
            )
            self.assertTrue(
                any(item["employee_id"] == emp_out.id for item in resp.data["who_is_out_today"])
            )
            self.assertGreaterEqual(len(resp.data["pending_approvals"]), 1)

        self.client.force_authenticate(self.user1)
        emp_resp = self.client.get("/api/v1/reports/dashboard-summary/")
        self.assertEqual(emp_resp.status_code, 200)
        self.assertNotIn("department_headcount", emp_resp.data)
        self.assertNotIn("who_is_out_today", emp_resp.data)
        self.assertNotIn("pending_approvals", emp_resp.data)
