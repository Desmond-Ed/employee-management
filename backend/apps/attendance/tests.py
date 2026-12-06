from datetime import date, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.attendance.models import Attendance
from apps.employees.models import Department, Employee

User = get_user_model()


def make_users_and_employee():
    dept = Department.objects.create(name="Engineering", budget=100000)
    employee = Employee.objects.create(
        employee_code="EMP001",
        name="Jane Doe",
        email="jane@test.com",
        department=dept,
        date_of_joining=date(2024, 1, 1),
        salary=90000,
    )
    other_employee = Employee.objects.create(
        employee_code="EMP002",
        name="John Smith",
        email="john@test.com",
        department=dept,
        date_of_joining=date(2024, 1, 1),
        salary=85000,
    )
    admin = User.objects.create_user(
        username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
    )
    hr = User.objects.create_user(
        username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
    )
    employee_user = User.objects.create_user(
        username="jane",
        email="jane@test.com",
        password="pw12345",
        role=User.Role.EMPLOYEE,
        employee=employee,
    )
    other_employee_user = User.objects.create_user(
        username="john",
        email="john@test.com",
        password="pw12345",
        role=User.Role.EMPLOYEE,
        employee=other_employee,
    )
    return {
        "dept": dept,
        "employee": employee,
        "other_employee": other_employee,
        "admin": admin,
        "hr": hr,
        "employee_user": employee_user,
        "other_employee_user": other_employee_user,
    }


class AttendanceModelValidationTests(TestCase):
    """The two business rules called out explicitly in the design doc
    (Section 9): no duplicate check-in per day, no check-out before
    check-in. Tested at the model layer as defense-in-depth beneath the
    API-level checks (covered separately below)."""

    def setUp(self):
        ctx = make_users_and_employee()
        self.employee = ctx["employee"]

    def test_checkout_before_checkin_rejected_by_model_clean(self):
        a = Attendance(
            employee=self.employee, date=date(2026, 1, 1), check_in=time(10, 0), check_out=time(9, 0)
        )
        with self.assertRaises(ValidationError):
            a.save()

    def test_duplicate_attendance_row_rejected_by_db_constraint(self):
        Attendance.objects.create(employee=self.employee, date=date(2026, 1, 1), check_in=time(9, 0))
        with self.assertRaises(Exception):
            # unique_together=('employee','date') — a second row for the
            # same day must fail at the DB level regardless of what the
            # API layer does.
            Attendance.objects.create(
                employee=self.employee, date=date(2026, 1, 1), check_in=time(9, 5)
            )

    def test_working_hours_and_overtime_computed_on_save(self):
        a = Attendance.objects.create(
            employee=self.employee, date=date(2026, 1, 2), check_in=time(9, 0), check_out=time(18, 30)
        )
        self.assertEqual(a.working_hours, 9.5)
        self.assertEqual(a.overtime, 1.5)  # 9.5 - 8.0 standard workday


class AttendanceAPITests(APITestCase):
    def setUp(self):
        ctx = make_users_and_employee()
        self.__dict__.update(ctx)

    def auth(self, user):
        self.client.force_authenticate(user=user)

    # --- check-in / check-out flow ---

    def test_employee_can_check_in(self):
        self.auth(self.employee_user)
        resp = self.client.post("/api/v1/attendance/check-in/")
        self.assertEqual(resp.status_code, 201)
        self.assertIsNotNone(resp.data["check_in"])
        self.assertIsNone(resp.data["check_out"])

    def test_employee_cannot_check_in_twice(self):
        self.auth(self.employee_user)
        self.client.post("/api/v1/attendance/check-in/")
        resp = self.client.post("/api/v1/attendance/check-in/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("Already checked in", resp.data["detail"])

    def test_employee_cannot_check_out_before_checking_in(self):
        self.auth(self.employee_user)
        resp = self.client.post("/api/v1/attendance/check-out/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("haven't checked in", resp.data["detail"])

    def test_employee_can_check_out_after_check_in(self):
        self.auth(self.employee_user)
        self.client.post("/api/v1/attendance/check-in/")
        resp = self.client.post("/api/v1/attendance/check-out/")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNotNone(resp.data["check_out"])

    def test_employee_cannot_check_out_twice(self):
        self.auth(self.employee_user)
        self.client.post("/api/v1/attendance/check-in/")
        self.client.post("/api/v1/attendance/check-out/")
        resp = self.client.post("/api/v1/attendance/check-out/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("Already checked out", resp.data["detail"])

    def test_admin_cannot_check_in(self):
        # Matrix: check-in/out is "Self" (Employee) only — N/A for
        # Admin/HR.
        self.auth(self.admin)
        resp = self.client.post("/api/v1/attendance/check-in/")
        self.assertEqual(resp.status_code, 403)

    def test_hr_cannot_check_in(self):
        self.auth(self.hr)
        resp = self.client.post("/api/v1/attendance/check-in/")
        self.assertEqual(resp.status_code, 403)

    # --- visibility / RBAC ---

    def test_employee_cannot_list_base_attendance_endpoint(self):
        # Per the design doc's endpoint list, the base /attendance/ list
        # is Admin/HR only; Employee uses /attendance/me/ instead.
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/attendance/")
        self.assertEqual(resp.status_code, 403)

    def test_employee_me_returns_only_own_records(self):
        Attendance.objects.create(employee=self.employee, date=date(2026, 1, 1), check_in=time(9, 0))
        Attendance.objects.create(
            employee=self.other_employee, date=date(2026, 1, 1), check_in=time(9, 0)
        )
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/attendance/me/")
        self.assertEqual(resp.status_code, 200)
        codes = [row["employee_code"] for row in resp.data["results"]]
        self.assertEqual(codes, ["EMP001"])

    def test_admin_can_list_all_attendance(self):
        Attendance.objects.create(employee=self.employee, date=date(2026, 1, 1), check_in=time(9, 0))
        Attendance.objects.create(
            employee=self.other_employee, date=date(2026, 1, 1), check_in=time(9, 0)
        )
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 2)

    def test_employee_cannot_view_another_employees_attendance_record(self):
        record = Attendance.objects.create(
            employee=self.other_employee, date=date(2026, 1, 1), check_in=time(9, 0)
        )
        self.auth(self.employee_user)
        resp = self.client.get(f"/api/v1/attendance/{record.id}/")
        self.assertEqual(resp.status_code, 404)

    # --- manual corrections (Admin-only, beyond the explicit matrix) ---

    def test_admin_can_manually_create_attendance(self):
        self.auth(self.admin)
        resp = self.client.post(
            "/api/v1/attendance/",
            {
                "employee": self.employee.id,
                "date": "2026-03-01",
                "status": "absent",
            },
        )
        self.assertEqual(resp.status_code, 201)

    def test_hr_cannot_manually_create_attendance(self):
        self.auth(self.hr)
        resp = self.client.post(
            "/api/v1/attendance/",
            {"employee": self.employee.id, "date": "2026-03-02", "status": "absent"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_employee_cannot_manually_create_attendance(self):
        self.auth(self.employee_user)
        resp = self.client.post(
            "/api/v1/attendance/",
            {"employee": self.employee.id, "date": "2026-03-03", "status": "absent"},
        )
        self.assertEqual(resp.status_code, 403)

    # --- monthly report ---

    def test_monthly_report_aggregates_correctly(self):
        today = timezone.localdate().replace(day=1)
        Attendance.objects.create(
            employee=self.employee, date=today, check_in=time(9, 0), check_out=time(17, 0)
        )
        Attendance.objects.create(
            employee=self.employee,
            date=today + timedelta(days=1),
            check_in=time(9, 0),
            check_out=time(18, 0),
        )
        Attendance.objects.create(
            employee=self.employee, date=today + timedelta(days=2), status=Attendance.Status.ABSENT
        )

        self.auth(self.admin)
        resp = self.client.get(
            f"/api/v1/attendance/report/monthly/?month={today.month}&year={today.year}"
        )
        self.assertEqual(resp.status_code, 200)
        row = next(r for r in resp.data["results"] if r["employee__employee_code"] == "EMP001")
        self.assertEqual(row["days_present"], 2)
        self.assertEqual(row["days_absent"], 1)
        self.assertEqual(float(row["total_working_hours"]), 17.0)  # 8.0 + 9.0

    def test_employee_cannot_access_monthly_report(self):
        self.auth(self.employee_user)
        resp = self.client.get("/api/v1/attendance/report/monthly/")
        self.assertEqual(resp.status_code, 403)

    def test_non_numeric_month_gets_clean_400_not_500(self):
        """Regression test from the Phase 5 QA pass: ?month=abc used to
        raise an unhandled ValueError from a bare int() call and surface
        as a 500."""
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/report/monthly/?month=abc&year=2026")
        self.assertEqual(resp.status_code, 400)

    def test_month_out_of_range_gets_clean_400(self):
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/report/monthly/?month=13&year=2026")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_year_gets_clean_400_not_500(self):
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/report/monthly/?month=8&year=abc")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_department_gets_clean_400_not_500(self):
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/report/monthly/?department=abc")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_employee_filter_gets_clean_400_not_500(self):
        self.auth(self.admin)
        resp = self.client.get("/api/v1/attendance/report/monthly/?employee=abc")
        self.assertEqual(resp.status_code, 400)

    def test_out_of_range_year_and_unicode_digit_get_clean_400_not_500(self):
        self.auth(self.admin)
        self.assertEqual(
            self.client.get("/api/v1/attendance/report/monthly/?month=1&year=0").status_code, 400
        )
        self.assertEqual(
            self.client.get("/api/v1/attendance/report/monthly/?month=1&year=10000").status_code, 400
        )
        self.assertEqual(
            self.client.get("/api/v1/attendance/report/monthly/?month=\u00b2&year=2026").status_code, 400
        )

    def test_manual_create_with_checkout_before_checkin_gets_400_not_500(self):
        self.auth(self.admin)
        resp = self.client.post(
            "/api/v1/attendance/",
            {
                "employee": self.employee.id,
                "date": "2026-08-20",
                "check_in": "17:00:00",
                "check_out": "09:00:00",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_clearing_checkout_resets_working_hours_and_overtime(self):
        record = Attendance.objects.create(
            employee=self.employee,
            date=date(2026, 8, 21),
            check_in=time(9, 0),
            check_out=time(19, 0),
        )
        self.assertGreater(record.working_hours, Decimal("0.00"))
        record.check_out = None
        record.save()
        self.assertEqual(record.working_hours, Decimal("0.00"))
        self.assertEqual(record.overtime, Decimal("0.00"))

    def test_check_in_rejects_bad_location_and_handles_invalid_xff_header(self):
        self.auth(self.employee_user)
        bad_loc = self.client.post(
            "/api/v1/attendance/check-in/",
            {"location": "x" * 300},
            format="json",
        )
        self.assertEqual(bad_loc.status_code, 400)

        ok = self.client.post(
            "/api/v1/attendance/check-in/",
            {"location": "HQ"},
            format="json",
            HTTP_X_FORWARDED_FOR="not-an-ip",
        )
        self.assertEqual(ok.status_code, 201)

    def test_check_in_does_not_overwrite_leave_or_absent_record(self):
        from django.utils import timezone

        Attendance.objects.create(
            employee=self.employee,
            date=timezone.localdate(),
            status=Attendance.Status.LEAVE,
        )
        self.auth(self.employee_user)
        resp = self.client.post("/api/v1/attendance/check-in/", {}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_hr_and_employee_cannot_manually_delete_attendance(self):
        record = Attendance.objects.create(
            employee=self.employee, date=date(2026, 8, 22), check_in=time(9, 0)
        )
        self.auth(self.hr)
        self.assertEqual(self.client.delete(f"/api/v1/attendance/{record.id}/").status_code, 403)
        self.auth(self.employee_user)
        self.assertEqual(self.client.delete(f"/api/v1/attendance/{record.id}/").status_code, 403)
