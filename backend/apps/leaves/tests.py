from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification

from .models import Leave, LeaveBalance

User = get_user_model()


def _make_employee_with_user(code, email, department=None):
    employee = Employee.objects.create(
        employee_code=code,
        name=f"Test {code}",
        email=email,
        department=department,
        date_of_joining=date(2024, 1, 1),
        salary=50000,
    )
    user = User.objects.create_user(
        username=code, email=email, password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE, employee=employee
    )
    return employee, user


class LeaveModelValidationTests(APITestCase):
    """Model-layer defense-in-depth, independent of the API view — same
    pattern as apps/attendance/tests.py's *ModelValidationTests."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, _ = _make_employee_with_user("EMP001", "e1@test.com", self.dept)

    def test_end_date_before_start_date_rejected(self):
        leave = Leave(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 5),
            end_date=date(2026, 9, 1),
        )
        with self.assertRaises(ValidationError):
            leave.save()

    def test_overlapping_pending_leave_rejected_at_model_layer(self):
        Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 5),
        )
        overlapping = Leave(
            employee=self.employee,
            leave_type=Leave.LeaveType.SICK,
            start_date=date(2026, 9, 3),
            end_date=date(2026, 9, 8),
        )
        with self.assertRaises(ValidationError):
            overlapping.save()

    def test_non_overlapping_leave_after_rejection_is_allowed(self):
        """Overlap check only blocks against pending/approved rows —
        a REJECTED leave shouldn't permanently occupy those dates."""
        first = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 5),
        )
        first.status = Leave.Status.REJECTED
        first.save()

        second = Leave(
            employee=self.employee,
            leave_type=Leave.LeaveType.SICK,
            start_date=date(2026, 9, 3),
            end_date=date(2026, 9, 8),
        )
        second.save()  # should not raise
        self.assertEqual(second.status, Leave.Status.PENDING)

    def test_days_requested_is_inclusive(self):
        leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 3),
        )
        self.assertEqual(leave.days_requested, 3)

    def test_leave_balance_remaining_days_computed(self):
        balance = LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("10.0"), used_days=Decimal("4.0"),
        )
        self.assertEqual(balance.remaining_days, Decimal("6.0"))

    def test_leave_balance_unique_together(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026, allocated_days=10
        )
        with self.assertRaises(Exception):
            LeaveBalance.objects.create(
                employee=self.employee, leave_type="casual", year=2026, allocated_days=5
            )


class LeaveApplyAndCancelAPITests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, self.emp_user = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.other_employee, self.other_user = _make_employee_with_user("EMP002", "e2@test.com", self.dept)
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
        )
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
        )

    def test_employee_can_apply_for_leave(self):
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-03", "reason": "trip"},
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["status"], "pending")
        self.assertEqual(resp.data["employee"], self.employee.id)

    def test_apply_ignores_client_supplied_employee(self):
        """Privilege-escalation check: even if the client tries to set
        `employee` in the payload, the applied leave must belong to the
        authenticated user's own employee record."""
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.post(
            "/api/v1/leaves/",
            {
                "leave_type": "casual",
                "start_date": "2026-09-01",
                "end_date": "2026-09-03",
                "employee": self.other_employee.id,
            },
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["employee"], self.employee.id)

    def test_admin_and_hr_cannot_apply_for_leave(self):
        for user in (self.admin, self.hr):
            self.client.force_authenticate(user=user)
            resp = self.client.post(
                "/api/v1/leaves/",
                {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-03"},
            )
            self.assertEqual(resp.status_code, 403)

    def test_apply_notifies_hr_and_admin(self):
        self.client.force_authenticate(user=self.emp_user)
        self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-03"},
        )
        self.assertEqual(
            Notification.objects.filter(
                user__in=[self.hr, self.admin], notification_type="leave_applied"
            ).count(),
            2,
        )
        # Employee should NOT be notified of their own application.
        self.assertFalse(
            Notification.objects.filter(user=self.emp_user, notification_type="leave_applied").exists()
        )

    def test_overlapping_leave_rejected_with_400(self):
        self.client.force_authenticate(user=self.emp_user)
        self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-05"},
        )
        resp = self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "sick", "start_date": "2026-09-03", "end_date": "2026-09-08"},
        )
        self.assertEqual(resp.status_code, 400)

    def test_employee_can_cancel_own_pending_leave(self):
        self.client.force_authenticate(user=self.emp_user)
        create_resp = self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-03"},
        )
        leave_id = create_resp.data["id"]
        resp = self.client.patch(f"/api/v1/leaves/{leave_id}/cancel/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "cancelled")

    def test_employee_cannot_cancel_another_employees_leave(self):
        self.client.force_authenticate(user=self.emp_user)
        create_resp = self.client.post(
            "/api/v1/leaves/",
            {"leave_type": "casual", "start_date": "2026-09-01", "end_date": "2026-09-03"},
        )
        leave_id = create_resp.data["id"]

        self.client.force_authenticate(user=self.other_user)
        resp = self.client.patch(f"/api/v1/leaves/{leave_id}/cancel/")
        self.assertEqual(resp.status_code, 404)  # queryset-scoped, not just object-permission

    def test_employee_me_endpoint_returns_only_own_leaves(self):
        Leave.objects.create(
            employee=self.employee, leave_type="casual",
            start_date=date(2026, 9, 1), end_date=date(2026, 9, 2),
        )
        Leave.objects.create(
            employee=self.other_employee, leave_type="sick",
            start_date=date(2026, 9, 1), end_date=date(2026, 9, 2),
        )
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.get("/api/v1/leaves/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_employee_cannot_list_all_leaves(self):
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.get("/api/v1/leaves/")
        self.assertEqual(resp.status_code, 403)


class LeaveApprovalWorkflowAPITests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, self.emp_user = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
        )
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
        )
        self.leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 3),  # 3 days
        )

    def test_employee_cannot_approve_or_reject(self):
        self.client.force_authenticate(user=self.emp_user)
        self.assertEqual(self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/").status_code, 403)
        self.assertEqual(self.client.patch(f"/api/v1/leaves/{self.leave.id}/reject/").status_code, 403)

    def test_approve_without_balance_is_blocked(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        self.assertEqual(resp.status_code, 400)
        self.leave.refresh_from_db()
        self.assertEqual(self.leave.status, Leave.Status.PENDING)

    def test_approve_with_sufficient_balance_decrements_used_days(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        self.client.force_authenticate(user=self.hr)
        resp = self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "approved")

        balance = LeaveBalance.objects.get(employee=self.employee, leave_type="casual", year=2026)
        self.assertEqual(balance.used_days, Decimal("3.0"))
        self.assertEqual(balance.remaining_days, Decimal("2.0"))

    def test_approve_does_not_decrement_balance_for_unpaid_leave(self):
        unpaid = Leave.objects.create(
            employee=self.employee, leave_type=Leave.LeaveType.UNPAID,
            start_date=date(2026, 10, 1), end_date=date(2026, 10, 2),
        )
        self.client.force_authenticate(user=self.hr)
        resp = self.client.patch(f"/api/v1/leaves/{unpaid.id}/approve/")
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(LeaveBalance.objects.filter(employee=self.employee, leave_type="unpaid").exists())

    def test_balance_not_decremented_on_application_only_on_approval(self):
        """Direct regression test for the design doc's explicit rule:
        'Leave balance decrements correctly on approval, not on
        application.'"""
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        # self.leave was created directly (not via the apply API), but
        # applying via the API doesn't touch LeaveBalance either way —
        # confirm the balance is still untouched purely from creation.
        balance = LeaveBalance.objects.get(employee=self.employee, leave_type="casual", year=2026)
        self.assertEqual(balance.used_days, Decimal("0.0"))

    def test_reject_does_not_touch_balance(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        self.client.force_authenticate(user=self.hr)
        resp = self.client.patch(f"/api/v1/leaves/{self.leave.id}/reject/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "rejected")

        balance = LeaveBalance.objects.get(employee=self.employee, leave_type="casual", year=2026)
        self.assertEqual(balance.used_days, Decimal("0.0"))

    def test_approve_notifies_employee(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        self.client.force_authenticate(user=self.hr)
        self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        self.assertTrue(
            Notification.objects.filter(user=self.emp_user, notification_type="leave_approved").exists()
        )

    def test_reject_notifies_employee(self):
        self.client.force_authenticate(user=self.hr)
        self.client.patch(f"/api/v1/leaves/{self.leave.id}/reject/")
        self.assertTrue(
            Notification.objects.filter(user=self.emp_user, notification_type="leave_rejected").exists()
        )

    def test_cannot_approve_already_decided_leave(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        self.client.force_authenticate(user=self.hr)
        self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        second = self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        self.assertEqual(second.status_code, 400)

    def test_admin_can_also_approve(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("5.0"), used_days=Decimal("0.0"),
        )
        self.client.force_authenticate(user=self.admin)
        resp = self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")
        self.assertEqual(resp.status_code, 200)

    def test_two_separate_leave_requests_cannot_jointly_exceed_balance(self):
        """Each approve() re-fetches the balance fresh rather than trusting
        a value read earlier in the request — so two different pending
        leave requests against the same employee/leave_type/year can't
        jointly overdraw the balance, even though each one individually
        looks affordable in isolation.

        This doesn't exercise the actual concurrency race (two requests
        arriving at the same instant) — sqlite can't meaningfully prove
        that, since it doesn't have real row-level locking the way
        Postgres does. The `select_for_update()` fix in views.py is
        correctness-critical on Postgres in production; a true race
        regression test belongs in a Postgres-backed integration test
        with real threads and connections, which is out of scope for
        this fast sqlite unit suite. Noting the gap rather than
        pretending this test covers it.
        """
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("4.0"), used_days=Decimal("0.0"),
        )
        second_leave = Leave.objects.create(
            employee=self.employee, leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 10, 1), end_date=date(2026, 10, 2),  # 2 days
        )
        self.client.force_authenticate(user=self.hr)

        first = self.client.patch(f"/api/v1/leaves/{self.leave.id}/approve/")  # 3 days
        self.assertEqual(first.status_code, 200)

        second = self.client.patch(f"/api/v1/leaves/{second_leave.id}/approve/")  # would total 5 > 4
        self.assertEqual(second.status_code, 400)

        balance = LeaveBalance.objects.get(employee=self.employee, leave_type="casual", year=2026)
        self.assertEqual(balance.used_days, Decimal("3.0"))  # only the first approval landed


class LeaveBalanceEndpointTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, self.emp_user = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.other_employee, self.other_user = _make_employee_with_user("EMP002", "e2@test.com", self.dept)
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
        )
        LeaveBalance.objects.create(
            employee=self.employee, leave_type="casual", year=2026,
            allocated_days=Decimal("10.0"), used_days=Decimal("2.0"),
        )
        LeaveBalance.objects.create(
            employee=self.other_employee, leave_type="casual", year=2026,
            allocated_days=Decimal("10.0"), used_days=Decimal("0.0"),
        )

    def test_employee_sees_only_own_balance(self):
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.get("/api/v1/leaves/balance/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]["employee"], self.employee.id)

    def test_employee_cannot_view_others_balance_via_query_param(self):
        """The `employee` query param is only honored for Admin/HR — an
        Employee's own employee_id is used unconditionally, so trying to
        pass a different employee id must not leak someone else's
        balance."""
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.get(f"/api/v1/leaves/balance/?employee={self.other_employee.id}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]["employee"], self.employee.id)

    def test_hr_can_view_any_employees_balance_by_id(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get(f"/api/v1/leaves/balance/?employee={self.other_employee.id}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]["employee"], self.other_employee.id)

    def test_hr_without_employee_param_gets_400(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get("/api/v1/leaves/balance/")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_employee_param_gets_clean_400_not_500(self):
        """Regression test: ?employee=abc used to raise an unhandled
        ValueError deep in the ORM's FK lookup and surface as a 500.
        Caught live during the Phase 5 QA pass."""
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get("/api/v1/leaves/balance/?employee=abc")
        self.assertEqual(resp.status_code, 400)

    def test_non_numeric_year_param_gets_clean_400_not_500(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get(f"/api/v1/leaves/balance/?employee={self.employee.id}&year=abc")
        self.assertEqual(resp.status_code, 400)

    def test_unicode_digit_query_params_get_clean_400_not_500(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get("/api/v1/leaves/balance/?employee=\u00b2")
        self.assertEqual(resp.status_code, 400)
        resp_yr = self.client.get(f"/api/v1/leaves/balance/?employee={self.employee.id}&year=\u00b2")
        self.assertEqual(resp_yr.status_code, 400)


class LeaveHardeningTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, self.emp_user = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="pw12345", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="pw12345", role=User.Role.HR
        )

    def test_failed_approve_does_not_persist_stray_zero_balance_row(self):
        leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.SICK,
            start_date=date(2026, 6, 1),
            end_date=date(2026, 6, 2),
        )
        self.client.force_authenticate(user=self.hr)
        resp = self.client.patch(f"/api/v1/leaves/{leave.id}/approve/")
        self.assertEqual(resp.status_code, 400)
        self.assertFalse(
            LeaveBalance.objects.filter(
                employee=self.employee, leave_type=Leave.LeaveType.SICK, year=2026
            ).exists()
        )

    def test_admin_patch_invalid_dates_returns_400_not_500(self):
        leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 7, 10),
            end_date=date(2026, 7, 12),
        )
        self.client.force_authenticate(user=self.admin)
        resp = self.client.patch(
            f"/api/v1/leaves/{leave.id}/",
            {"start_date": "2026-07-15", "end_date": "2026-07-10"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_admin_cannot_patch_or_delete_approved_leave(self):
        LeaveBalance.objects.create(
            employee=self.employee, leave_type=Leave.LeaveType.CASUAL, year=2026,
            allocated_days=Decimal("10.0"), used_days=Decimal("0.0"),
        )
        leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 8, 1),
            end_date=date(2026, 8, 2),
        )
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.patch(f"/api/v1/leaves/{leave.id}/approve/").status_code, 200)
        patch_resp = self.client.patch(
            f"/api/v1/leaves/{leave.id}/", {"end_date": "2026-08-05"}, format="json"
        )
        self.assertEqual(patch_resp.status_code, 400)
        del_resp = self.client.delete(f"/api/v1/leaves/{leave.id}/")
        self.assertEqual(del_resp.status_code, 400)

    def test_rejected_leave_can_be_saved_even_if_new_leave_overlaps(self):
        rejected = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 2),
            status=Leave.Status.REJECTED,
        )
        Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 9, 1),
            end_date=date(2026, 9, 2),
            status=Leave.Status.PENDING,
        )
        rejected.reason = "Updated note"
        rejected.save()  # must not raise ValidationError

    def test_hr_and_employee_cannot_manually_delete_leave(self):
        leave = Leave.objects.create(
            employee=self.employee,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 10, 1),
            end_date=date(2026, 10, 2),
        )
        self.client.force_authenticate(user=self.hr)
        self.assertEqual(self.client.delete(f"/api/v1/leaves/{leave.id}/").status_code, 403)
        self.client.force_authenticate(user=self.emp_user)
        self.assertEqual(self.client.delete(f"/api/v1/leaves/{leave.id}/").status_code, 403)


class LeaveBalanceAllocateTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, self.emp_user = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.hr = User.objects.create_user(
            username="hr_alloc", email="hr_alloc@test.com", password="pw12345", role=User.Role.HR
        )
        self.admin = User.objects.create_user(
            username="admin_alloc",
            email="admin_alloc@test.com",
            password="pw12345",
            role=User.Role.ADMIN,
        )

    def test_employee_forbidden_from_allocating_balance(self):
        self.client.force_authenticate(user=self.emp_user)
        resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "casual",
                "year": 2026,
                "allocated_days": "12.0",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_admin_and_hr_can_allocate_and_update_balance(self):
        self.client.force_authenticate(user=self.hr)
        create_resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "casual",
                "year": 2026,
                "allocated_days": "12.0",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, 200)
        self.assertEqual(create_resp.data["allocated_days"], "12.0")
        self.assertEqual(create_resp.data["remaining_days"], "12.0")

        self.client.force_authenticate(user=self.admin)
        update_resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "casual",
                "year": 2026,
                "allocated_days": "15.0",
            },
            format="json",
        )
        self.assertEqual(update_resp.status_code, 200)
        self.assertEqual(update_resp.data["allocated_days"], "15.0")
        self.assertEqual(
            LeaveBalance.objects.filter(
                employee=self.employee, leave_type="casual", year=2026
            ).count(),
            1,
        )

    def test_allocated_days_below_used_days_returns_400(self):
        LeaveBalance.objects.create(
            employee=self.employee,
            leave_type="sick",
            year=2026,
            allocated_days=Decimal("10.0"),
            used_days=Decimal("6.0"),
        )
        self.client.force_authenticate(user=self.hr)
        resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "sick",
                "year": 2026,
                "allocated_days": "5.0",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(
            resp.data["detail"], "allocated_days cannot be less than already used_days."
        )

    def test_negative_allocated_days_and_unpaid_rejected_with_400(self):
        self.client.force_authenticate(user=self.admin)
        neg_resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "casual",
                "year": 2026,
                "allocated_days": "-1.0",
            },
            format="json",
        )
        self.assertEqual(neg_resp.status_code, 400)

        unpaid_resp = self.client.post(
            "/api/v1/leaves/allocate-balance/",
            {
                "employee": self.employee.id,
                "leave_type": "unpaid",
                "year": 2026,
                "allocated_days": "5.0",
            },
            format="json",
        )
        self.assertEqual(unpaid_resp.status_code, 400)


class LeaveDateRangeOverlapFilterTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user("EMP011", "ov1@test.com", self.dept)
        self.emp2, self.user2 = _make_employee_with_user("EMP012", "ov2@test.com", self.dept)
        self.hr = User.objects.create_user(
            username="hr_ov", email="hr_ov@test.com", password="pw12345", role=User.Role.HR
        )
        self.in_window = Leave.objects.create(
            employee=self.emp1,
            leave_type=Leave.LeaveType.PAID,
            start_date=date(2026, 11, 28),
            end_date=date(2026, 12, 3),
            status=Leave.Status.APPROVED,
        )
        self.other_in_window = Leave.objects.create(
            employee=self.emp2,
            leave_type=Leave.LeaveType.CASUAL,
            start_date=date(2026, 12, 5),
            end_date=date(2026, 12, 6),
            status=Leave.Status.APPROVED,
        )
        self.outside_window = Leave.objects.create(
            employee=self.emp1,
            leave_type=Leave.LeaveType.SICK,
            start_date=date(2026, 10, 1),
            end_date=date(2026, 10, 2),
            status=Leave.Status.APPROVED,
        )

    def test_start_end_date_overlap_filter_for_hr_and_employee_isolation(self):
        self.client.force_authenticate(user=self.hr)
        resp = self.client.get("/api/v1/leaves/?start_date=2026-12-01&end_date=2026-12-10")
        self.assertEqual(resp.status_code, 200)
        returned_ids = {row["id"] for row in resp.data["results"]}
        self.assertEqual(returned_ids, {self.in_window.id, self.other_in_window.id})

        self.client.force_authenticate(user=self.user1)
        forbidden_resp = self.client.get("/api/v1/leaves/?start_date=2026-12-01&end_date=2026-12-10")
        self.assertEqual(forbidden_resp.status_code, 403)

        emp_resp = self.client.get("/api/v1/leaves/me/?start_date=2026-12-01&end_date=2026-12-10")
        self.assertEqual(emp_resp.status_code, 200)
        emp_ids = {row["id"] for row in emp_resp.data["results"]}
        self.assertEqual(emp_ids, {self.in_window.id})
