from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db.models.signals import post_save, pre_save
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.attendance.models import Attendance
from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod

from .models import AuditLog
from .services import audit_actor, clear_audit_actor, get_audit_actor, record_audit_log, set_audit_actor

User = get_user_model()


class AuditPermissionAndReadOnlyTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )
        self.emp = User.objects.create_user(
            username="emp", email="emp@test.com", password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE
        )
        self.dept = Department.objects.create(name="Engineering", budget=Decimal("50000.00"))
        self.log = AuditLog.objects.filter(model_name="Department", object_id=str(self.dept.pk)).first()

    def test_unauthenticated_gets_401(self):
        self.assertEqual(self.client.get("/api/v1/audit/").status_code, 401)
        self.assertEqual(self.client.get(f"/api/v1/audit/{self.log.pk}/").status_code, 401)

    def test_hr_and_employee_forbidden_from_audit(self):
        self.client.force_authenticate(user=self.hr)
        self.assertEqual(self.client.get("/api/v1/audit/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/audit/{self.log.pk}/").status_code, 403)

        self.client.force_authenticate(user=self.emp)
        self.assertEqual(self.client.get("/api/v1/audit/").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/audit/{self.log.pk}/").status_code, 403)

    def test_admin_can_list_and_retrieve_audit(self):
        self.client.force_authenticate(user=self.admin)

        list_resp = self.client.get("/api/v1/audit/")
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp.data["count"], 1)
        item = list_resp.data["results"][0]
        self.assertEqual(item["model_name"], "Department")
        self.assertEqual(item["action"], AuditLog.Action.CREATE)
        self.assertEqual(item["object_id"], str(self.dept.pk))
        self.assertIsNone(item["actor"])
        self.assertIsNone(item["actor_email"])

        detail_resp = self.client.get(f"/api/v1/audit/{self.log.pk}/")
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(detail_resp.data["id"], self.log.pk)

    def test_audit_endpoint_is_read_only(self):
        self.client.force_authenticate(user=self.admin)

        post_resp = self.client.post(
            "/api/v1/audit/",
            {
                "action": "create",
                "model_name": "Employee",
                "object_id": "1",
                "object_repr": "E001",
            },
        )
        self.assertEqual(post_resp.status_code, 405)

        patch_resp = self.client.patch(f"/api/v1/audit/{self.log.pk}/", {"model_name": "Other"})
        self.assertEqual(patch_resp.status_code, 405)

        delete_resp = self.client.delete(f"/api/v1/audit/{self.log.pk}/")
        self.assertEqual(delete_resp.status_code, 405)


class AuditSignalTests(APITestCase):
    def setUp(self):
        clear_audit_actor()
        self.admin = User.objects.create_user(
            username="admin_sig", email="admin_sig@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
        )

    def tearDown(self):
        clear_audit_actor()

    def test_department_create_update_delete_audited(self):
        dept = Department.objects.create(name="Finance", budget=Decimal("10000.00"))
        dept_pk = str(dept.pk)
        create_log = AuditLog.objects.get(
            model_name="Department", object_id=dept_pk, action=AuditLog.Action.CREATE
        )
        self.assertEqual(create_log.object_repr, "Finance")

        dept.budget = Decimal("20000.00")
        dept.save()
        update_log = AuditLog.objects.get(
            model_name="Department", object_id=dept_pk, action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.changes["budget"]["old"], "10000.00")
        self.assertEqual(update_log.changes["budget"]["new"], "20000.00")

        dept.delete()
        delete_log = AuditLog.objects.get(
            model_name="Department", object_id=dept_pk, action=AuditLog.Action.DELETE
        )
        self.assertEqual(delete_log.object_repr, "Finance")

    def test_employee_create_update_delete_audited(self):
        dept = Department.objects.create(name="HR")
        emp = Employee.objects.create(
            employee_code="EMP001",
            name="Jane Doe",
            email="jane@test.com",
            department=dept,
            date_of_joining=date(2025, 1, 15),
            salary=Decimal("5000.00"),
        )
        emp_pk = str(emp.pk)
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Employee", object_id=emp_pk, action=AuditLog.Action.CREATE
            ).exists()
        )

        emp.salary = Decimal("5500.00")
        emp.save()
        update_log = AuditLog.objects.get(
            model_name="Employee", object_id=emp_pk, action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.changes["salary"]["old"], "5000.00")
        self.assertEqual(update_log.changes["salary"]["new"], "5500.00")

        emp.delete()
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Employee", object_id=emp_pk, action=AuditLog.Action.DELETE
            ).exists()
        )

    def test_leave_create_update_delete_audited(self):
        emp = Employee.objects.create(
            employee_code="EMP002",
            name="John Smith",
            email="john@test.com",
            date_of_joining=date(2025, 2, 1),
            salary=Decimal("4000.00"),
        )
        leave = Leave.objects.create(
            employee=emp,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 5, 10),
            end_date=date(2026, 5, 11),
            reason="Family trip",
        )
        leave_pk = str(leave.pk)
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Leave", object_id=leave_pk, action=AuditLog.Action.CREATE
            ).exists()
        )

        leave.status = Leave.Status.APPROVED
        leave.approved_by = self.admin
        leave.save()
        update_log = AuditLog.objects.get(
            model_name="Leave", object_id=leave_pk, action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.changes["status"]["old"], Leave.Status.PENDING)
        self.assertEqual(update_log.changes["status"]["new"], Leave.Status.APPROVED)

        leave.delete()
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Leave", object_id=leave_pk, action=AuditLog.Action.DELETE
            ).exists()
        )

    def test_payroll_create_update_delete_audited(self):
        emp = Employee.objects.create(
            employee_code="EMP003",
            name="Alice Wong",
            email="alice@test.com",
            date_of_joining=date(2025, 3, 1),
            salary=Decimal("6000.00"),
        )
        period = PayrollPeriod.objects.create(
            month=6,
            year=2026,
            start_date=date(2026, 6, 1),
            end_date=date(2026, 6, 30),
        )
        payroll = Payroll.objects.create(
            employee=emp,
            period=period,
            basic_salary=Decimal("6000.00"),
        )
        payroll_pk = str(payroll.pk)
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Payroll", object_id=payroll_pk, action=AuditLog.Action.CREATE
            ).exists()
        )

        payroll.bonus = Decimal("500.00")
        payroll.save()
        update_log = AuditLog.objects.get(
            model_name="Payroll", object_id=payroll_pk, action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.changes["bonus"]["old"], "0.00")
        self.assertEqual(update_log.changes["bonus"]["new"], "500.00")

        payroll.delete()
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Payroll", object_id=payroll_pk, action=AuditLog.Action.DELETE
            ).exists()
        )

    def test_non_audited_models_do_not_create_audit_logs(self):
        emp = Employee.objects.create(
            employee_code="EMP004",
            name="Bob Lee",
            email="bob@test.com",
            date_of_joining=date(2025, 4, 1),
            salary=Decimal("4500.00"),
        )
        period = PayrollPeriod.objects.create(
            month=7,
            year=2026,
            start_date=date(2026, 7, 1),
            end_date=date(2026, 7, 31),
        )
        AuditLog.objects.all().delete()

        # Attendance
        att = Attendance.objects.create(employee=emp, date=date(2026, 7, 2))
        att.status = Attendance.Status.HALF_DAY
        att.save()
        att.delete()

        # Notification
        notif = Notification.objects.create(
            user=self.admin,
            message="Test notification",
            notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
        )
        notif.is_read = True
        notif.save()
        notif.delete()

        # LeaveBalance
        bal = LeaveBalance.objects.create(
            employee=emp, leave_type=Leave.LeaveType.PAID, year=2026, allocated_days=Decimal("10.0")
        )
        bal.used_days = Decimal("2.0")
        bal.save()
        bal.delete()

        # PayrollPeriod
        period.status = PayrollPeriod.Status.PROCESSING
        period.save()
        period.delete()

        # User
        other_user = User.objects.create_user(
            username="other", email="other@test.com", password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE
        )
        other_user.first_name = "Updated"
        other_user.save()
        other_user.delete()

        self.assertEqual(AuditLog.objects.count(), 0)

    def test_actor_context_and_record_audit_log_service(self):
        self.assertIsNone(get_audit_actor())
        token = set_audit_actor(self.admin)
        self.assertEqual(get_audit_actor(), self.admin)

        dept = Department.objects.create(name="Legal")
        log = AuditLog.objects.get(
            model_name="Department", object_id=str(dept.pk), action=AuditLog.Action.CREATE
        )
        self.assertEqual(log.actor, self.admin)

        # Reset and verify actor defaults back to None
        from .services import reset_audit_actor

        reset_audit_actor(token)
        self.assertIsNone(get_audit_actor())

        with audit_actor(self.admin):
            dept.name = "Legal & Compliance"
            dept.save()

        update_log = AuditLog.objects.get(
            model_name="Department", object_id=str(dept.pk), action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.actor, self.admin)
        self.assertIsNone(get_audit_actor())

        # Direct service call with explicit actor and Decimal changes
        explicit_log = record_audit_log(
            action=AuditLog.Action.UPDATE,
            instance=dept,
            actor=self.admin,
            changes={"budget": {"old": Decimal("0.00"), "new": Decimal("100.00")}},
        )
        self.assertEqual(explicit_log.actor, self.admin)
        self.assertEqual(explicit_log.changes["budget"]["new"], "100.00")

    def test_raw_signal_skipped(self):
        dept = Department.objects.create(name="RawDept")
        AuditLog.objects.all().delete()

        pre_save.send(sender=Department, instance=dept, raw=True, update_fields=None)
        post_save.send(sender=Department, instance=dept, created=False, raw=True, update_fields=None)
        post_save.send(sender=Department, instance=dept, created=True, raw=True, update_fields=None)

        self.assertEqual(AuditLog.objects.count(), 0)

    def test_save_with_update_fields_only_records_specified_fields(self):
        dept = Department.objects.create(name="InitialDept", budget=Decimal("100.00"))
        dept.name = "UnsavedName"
        dept.budget = Decimal("250.00")
        dept.save(update_fields=["budget"])

        update_log = AuditLog.objects.get(
            model_name="Department", object_id=str(dept.pk), action=AuditLog.Action.UPDATE
        )
        self.assertIn("budget", update_log.changes)
        self.assertNotIn("name", update_log.changes)
        self.assertEqual(update_log.changes["budget"]["old"], "100.00")
        self.assertEqual(update_log.changes["budget"]["new"], "250.00")

    def test_cascade_delete_employee_with_linked_leave_and_payroll(self):
        emp = Employee.objects.create(
            employee_code="EMP005",
            name="Cascade Emp",
            email="cascade@test.com",
            date_of_joining=date(2025, 5, 1),
            salary=Decimal("4000.00"),
        )
        leave = Leave.objects.create(
            employee=emp,
            leave_type=Leave.LeaveType.SICK,
            start_date=date(2026, 8, 1),
            end_date=date(2026, 8, 2),
        )
        period = PayrollPeriod.objects.create(
            month=8,
            year=2026,
            start_date=date(2026, 8, 1),
            end_date=date(2026, 8, 31),
        )
        payroll = Payroll.objects.create(
            employee=emp,
            period=period,
            basic_salary=Decimal("4000.00"),
        )
        emp_pk = str(emp.pk)
        leave_pk = str(leave.pk)
        payroll_pk = str(payroll.pk)

        emp.delete()

        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Employee", object_id=emp_pk, action=AuditLog.Action.DELETE
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Leave", object_id=leave_pk, action=AuditLog.Action.DELETE
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(
                model_name="Payroll", object_id=payroll_pk, action=AuditLog.Action.DELETE
            ).exists()
        )


class AuditFilterTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin_flt", email="admin_flt@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr_flt", email="hr_flt@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )
        with audit_actor(self.admin):
            self.dept = Department.objects.create(name="Ops")
        with audit_actor(self.hr):
            self.emp = Employee.objects.create(
                employee_code="EMP100",
                name="Filter Emp",
                email="filter@test.com",
                department=self.dept,
                date_of_joining=date(2025, 1, 1),
                salary=Decimal("3000.00"),
            )
            self.emp.salary = Decimal("3500.00")
            self.emp.save()

        self.client.force_authenticate(user=self.admin)

    def test_filter_by_model_name_iexact_and_action(self):
        resp = self.client.get("/api/v1/audit/?model_name=employee&action=update")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)
        row = resp.data["results"][0]
        self.assertEqual(row["model_name"], "Employee")
        self.assertEqual(row["action"], "update")
        self.assertEqual(row["actor"], self.hr.pk)
        self.assertEqual(row["actor_email"], self.hr.email)
        self.assertEqual(row["actor_role"], User.Role.HR)
        self.assertEqual(row["previous_state"], {"salary": "3000.00"})
        self.assertEqual(row["new_state"], {"salary": "3500.00"})
        self.assertEqual(row["changed_fields"], ["salary"])

    def test_filter_by_actor_and_date_range(self):
        resp = self.client.get(f"/api/v1/audit/?actor={self.admin.pk}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)
        self.assertEqual(resp.data["results"][0]["model_name"], "Department")

        today = timezone.localdate()
        yesterday = today - timedelta(days=1)
        tomorrow = today + timedelta(days=1)

        in_range = self.client.get(f"/api/v1/audit/?date_from={yesterday}&date_to={tomorrow}")
        self.assertEqual(in_range.status_code, 200)
        self.assertEqual(in_range.data["count"], 3)

        out_of_range = self.client.get(f"/api/v1/audit/?date_to={yesterday}")
        self.assertEqual(out_of_range.status_code, 200)
        self.assertEqual(out_of_range.data["count"], 0)

    def test_malformed_actor_filter_returns_400(self):
        for bad_actor in ("abc", "1.5", "0", "9223372036854775808"):
            resp = self.client.get(f"/api/v1/audit/?actor={bad_actor}")
            self.assertEqual(resp.status_code, 400, f"Expected 400 for actor={bad_actor}")

    def test_malformed_date_from_returns_400(self):
        resp = self.client.get("/api/v1/audit/?date_from=bad")
        self.assertEqual(resp.status_code, 400)


class AuditRequestActorMiddlewareTests(APITestCase):
    def setUp(self):
        clear_audit_actor()
        self.admin = User.objects.create_user(
            username="admin_jwt",
            email="admin_jwt@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.ADMIN,
        )
        self.dept = Department.objects.create(name="Platform", budget=Decimal("80000.00"))

    def tearDown(self):
        clear_audit_actor()

    def test_jwt_authenticated_request_records_actor_and_clears_after_request(self):
        login_resp = self.client.post(
            "/api/v1/auth/login/",
            {"email": "admin_jwt@test.com", "password": "Xk9#mQp2vR7z"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, 200)
        access = login_resp.data["access"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        create_resp = self.client.post(
            "/api/v1/employees/",
            {
                "employee_code": "EMP777",
                "name": "JWT Audited",
                "email": "jwtaudited@test.com",
                "department": self.dept.pk,
                "date_of_joining": "2025-06-01",
                "salary": "65000.00",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, 201)
        emp_id = str(create_resp.data["id"])

        create_log = AuditLog.objects.get(
            model_name="Employee", object_id=emp_id, action=AuditLog.Action.CREATE
        )
        self.assertEqual(create_log.actor, self.admin)
        self.assertIsNone(get_audit_actor())

        patch_resp = self.client.patch(
            f"/api/v1/employees/{emp_id}/",
            {"salary": "70000.00"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)

        update_log = AuditLog.objects.get(
            model_name="Employee", object_id=emp_id, action=AuditLog.Action.UPDATE
        )
        self.assertEqual(update_log.actor, self.admin)
        self.assertIsNone(get_audit_actor())
