from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.payroll.models import PayrollPeriod

from .models import AuditLog

User = get_user_model()


def _make_admin():
    return User.objects.create_user(
        username="admin", email="admin@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
    )


def _make_hr():
    return User.objects.create_user(
        username="hr", email="hr@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
    )


class AuditLogSignalTests(APITestCase):
    """Verifies the four in-scope models (Employee, Department, Leave,
    Payroll) produce AuditLog entries via signals, and that logging is
    NOT triggered for out-of-scope models (Attendance, PerformanceReview)
    — the design doc explicitly recommends a narrow scope over auditing
    everything, and that's only meaningful if the narrowing actually
    holds."""

    def setUp(self):
        self.admin = _make_admin()
        self.client.force_authenticate(self.admin)

    def test_creating_a_department_logs_created(self):
        self.client.post("/api/v1/departments/", {"name": "Ops", "budget": "5000"}, format="json")
        self.assertTrue(
            AuditLog.objects.filter(entity="Department", action=AuditLog.Action.CREATED).exists()
        )

    def test_creating_an_employee_logs_created_with_attributed_user(self):
        dept = Department.objects.create(name="Eng", budget=1000)
        self.client.post(
            "/api/v1/employees/",
            {
                "employee_code": "E1", "name": "A", "email": "a@a.com", "department": dept.id,
                "date_of_joining": "2024-01-01", "salary": "50000",
            },
            format="json",
        )
        entry = AuditLog.objects.filter(entity="Employee", action=AuditLog.Action.CREATED).first()
        self.assertIsNotNone(entry)
        self.assertEqual(entry.user, self.admin)

    def test_updating_an_employee_logs_updated(self):
        dept = Department.objects.create(name="Eng", budget=1000)
        emp = Employee.objects.create(
            employee_code="E2", name="B", email="b@b.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=1000,
        )
        AuditLog.objects.all().delete()  # isolate from the create-time entry
        self.client.patch(f"/api/v1/employees/{emp.id}/", {"designation": "Lead"}, format="json")
        self.assertTrue(
            AuditLog.objects.filter(
                entity="Employee", entity_id=emp.id, action=AuditLog.Action.UPDATED
            ).exists()
        )

    def test_deleting_a_department_logs_deleted(self):
        dept = Department.objects.create(name="Temp", budget=1)
        dept_id = dept.id
        self.client.delete(f"/api/v1/departments/{dept_id}/")
        self.assertTrue(
            AuditLog.objects.filter(
                entity="Department", entity_id=dept_id, action=AuditLog.Action.DELETED
            ).exists()
        )

    def test_approving_a_leave_logs_approved_not_generic_updated(self):
        dept = Department.objects.create(name="Eng", budget=1000)
        emp = Employee.objects.create(
            employee_code="E3", name="C", email="c@c.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=1000,
        )
        User.objects.create_user(
            username="emp3", email="emp3@test.com", password="Xk9#mQp2vR7z",
            role=User.Role.EMPLOYEE, employee=emp,
        )
        leave = Leave.objects.create(
            employee=emp, leave_type="casual", start_date=date(2027, 1, 5),
            end_date=date(2027, 1, 6), status=Leave.Status.PENDING,
        )
        LeaveBalance.objects.create(
            employee=emp, leave_type="casual", year=2027,
            allocated_days=5, used_days=0,
        )
        hr = _make_hr()
        self.client.force_authenticate(hr)
        self.client.patch(f"/api/v1/leaves/{leave.id}/approve/")
        self.assertTrue(
            AuditLog.objects.filter(
                entity="Leave", entity_id=leave.id, action=AuditLog.Action.APPROVED
            ).exists()
        )
        self.assertFalse(
            AuditLog.objects.filter(
                entity="Leave", entity_id=leave.id, action=AuditLog.Action.UPDATED
            ).exists()
        )

    def test_generating_payroll_logs_created_for_each_row(self):
        dept = Department.objects.create(name="Eng", budget=1000)
        Employee.objects.create(
            employee_code="E4", name="D", email="d@d.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=50000,
        )
        period = PayrollPeriod.objects.create(
            month=1, year=2099, start_date=date(2099, 1, 1), end_date=date(2099, 1, 31)
        )
        self.client.post(f"/api/v1/payroll/periods/{period.id}/generate/")
        self.assertTrue(AuditLog.objects.filter(entity="Payroll", action=AuditLog.Action.CREATED).exists())

    def test_attendance_is_not_audited(self):
        """Out-of-scope model — deliberately not in the audited set."""
        from apps.attendance.models import Attendance

        dept = Department.objects.create(name="Eng", budget=1000)
        emp = Employee.objects.create(
            employee_code="E5", name="E", email="e@e.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=1000,
        )
        Attendance.objects.create(employee=emp, date=date(2027, 1, 1), check_in="09:00:00")
        self.assertFalse(AuditLog.objects.filter(entity="Attendance").exists())

    def test_performance_review_is_not_audited(self):
        from apps.performance.models import PerformanceReview

        dept = Department.objects.create(name="Eng", budget=1000)
        emp1 = Employee.objects.create(
            employee_code="E6", name="F", email="f@f.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=1000,
        )
        emp2 = Employee.objects.create(
            employee_code="E7", name="G", email="g@g.com", department=dept,
            date_of_joining=date(2024, 1, 1), salary=1000,
        )
        PerformanceReview.objects.create(
            employee=emp1, reviewer=emp2, rating=4, review_date=date(2027, 1, 1)
        )
        self.assertFalse(AuditLog.objects.filter(entity="PerformanceReview").exists())


class AuditLogAccessAPITests(APITestCase):
    """RBAC matrix row: 'View audit log: Admin Yes, HR No, Employee No'
    — narrower than the usual Admin/HR split."""

    def setUp(self):
        Department.objects.create(name="Seed", budget=1)  # generates one AuditLog entry
        self.admin = _make_admin()
        self.hr = _make_hr()

    def test_admin_can_list_audit_log(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/audit/")
        self.assertEqual(resp.status_code, 200)

    def test_hr_cannot_list_audit_log(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.get("/api/v1/audit/")
        self.assertEqual(resp.status_code, 403)

    def test_unauthenticated_cannot_list_audit_log(self):
        resp = self.client.get("/api/v1/audit/")
        self.assertEqual(resp.status_code, 401)

    def test_audit_log_is_read_only_even_for_admin(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/v1/audit/", {"action": "created", "entity": "Fake", "entity_id": 1}, format="json"
        )
        self.assertEqual(resp.status_code, 405)

    def test_filter_by_non_numeric_entity_id_gets_clean_400_not_500(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/audit/?entity_id=abc")
        self.assertEqual(resp.status_code, 400)
