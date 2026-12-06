from datetime import date

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification

from .models import PerformanceReview

User = get_user_model()


def _make_employee_with_user(code, email, department):
    employee = Employee.objects.create(
        employee_code=code,
        name=f"Employee {code}",
        email=email,
        department=department,
        date_of_joining=date(2024, 1, 1),
        salary=60000,
    )
    user = User.objects.create_user(
        username=code,
        email=email,
        password="Xk9#mQp2vR7z",
        role=User.Role.EMPLOYEE,
        employee=employee,
    )
    return employee, user


class PerformanceReviewModelTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp, _ = _make_employee_with_user("EMP001", "e1@test.com", self.dept)

    def test_rating_must_be_between_1_and_5(self):
        low = PerformanceReview(
            employee=self.emp, review_period="2026-Q1", review_date=date(2026, 3, 31), rating=0
        )
        with self.assertRaises(ValidationError):
            low.full_clean()

        high = PerformanceReview(
            employee=self.emp, review_period="2026-Q1", review_date=date(2026, 3, 31), rating=6
        )
        with self.assertRaises(ValidationError):
            high.full_clean()

    def test_unique_employee_and_review_period_constraint(self):
        PerformanceReview.objects.create(
            employee=self.emp, review_period="2026-Q1", review_date=date(2026, 3, 31), rating=4
        )
        with self.assertRaises(IntegrityError):
            PerformanceReview.objects.create(
                employee=self.emp, review_period="2026-Q1", review_date=date(2026, 4, 1), rating=5
            )


class PerformanceReviewAPITests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.other_dept = Department.objects.create(name="Product", budget=80000)
        self.emp1, self.user1 = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.emp2, self.user2 = _make_employee_with_user("EMP002", "e2@test.com", self.other_dept)
        self.unlinked_emp = User.objects.create_user(
            username="unlinked", email="unlinked@test.com", password="Xk9#mQp2vR7z", role=User.Role.EMPLOYEE
        )
        self.admin = User.objects.create_user(
            username="admin", email="admin@test.com", password="Xk9#mQp2vR7z", role=User.Role.ADMIN
        )
        self.hr = User.objects.create_user(
            username="hr", email="hr@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )

        self.draft_review = PerformanceReview.objects.create(
            employee=self.emp1,
            reviewer=self.hr,
            review_period="2026-Q1",
            review_date=date(2026, 3, 31),
            rating=4,
            goals="Ship v2",
            strengths="Ownership",
            status=PerformanceReview.Status.DRAFT,
        )
        self.submitted_review = PerformanceReview.objects.create(
            employee=self.emp1,
            reviewer=self.admin,
            review_period="2025-Q4",
            review_date=date(2025, 12, 31),
            rating=5,
            status=PerformanceReview.Status.SUBMITTED,
        )
        self.other_review = PerformanceReview.objects.create(
            employee=self.emp2,
            reviewer=self.hr,
            review_period="2025-Q4",
            review_date=date(2025, 12, 31),
            rating=3,
            status=PerformanceReview.Status.SUBMITTED,
        )

    # --- Auth & RBAC ---

    def test_unauthenticated_rejected(self):
        self.assertEqual(self.client.get("/api/v1/performance/").status_code, 401)

    def test_admin_and_hr_have_full_crud(self):
        for actor, period in ((self.admin, "2026-Q2"), (self.hr, "2026-Q3")):
            self.client.force_authenticate(actor)
            create_resp = self.client.post(
                "/api/v1/performance/",
                {
                    "employee": self.emp1.id,
                    "review_period": period,
                    "review_date": "2026-06-30",
                    "rating": 4,
                    "comments": "Solid work",
                },
                format="json",
            )
            self.assertEqual(create_resp.status_code, 201)
            self.assertEqual(create_resp.data["reviewer"], actor.id)
            review_id = create_resp.data["id"]

            patch_resp = self.client.patch(
                f"/api/v1/performance/{review_id}/", {"rating": 5}, format="json"
            )
            self.assertEqual(patch_resp.status_code, 200)
            self.assertEqual(patch_resp.data["rating"], 5)

            del_resp = self.client.delete(f"/api/v1/performance/{review_id}/")
            self.assertEqual(del_resp.status_code, 204)

    def test_employee_cannot_create_update_delete_submit_or_view_summary(self):
        self.client.force_authenticate(self.user1)
        self.assertEqual(
            self.client.post(
                "/api/v1/performance/",
                {
                    "employee": self.emp1.id,
                    "review_period": "2026-Q4",
                    "review_date": "2026-12-31",
                    "rating": 5,
                },
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/performance/{self.submitted_review.id}/", {"rating": 5}, format="json"
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/performance/{self.submitted_review.id}/").status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/performance/{self.draft_review.id}/submit/").status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/v1/performance/summary/").status_code, 403)

    def test_employee_sees_only_own_submitted_or_acknowledged_reviews(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/performance/me/")
        self.assertEqual(resp.status_code, 200)
        ids = [row["id"] for row in resp.data["results"]]
        self.assertEqual(ids, [self.submitted_review.id])

        # Own draft review is hidden (404)
        self.assertEqual(
            self.client.get(f"/api/v1/performance/{self.draft_review.id}/").status_code, 404
        )
        # Another employee's review is hidden (404)
        self.assertEqual(
            self.client.get(f"/api/v1/performance/{self.other_review.id}/").status_code, 404
        )

    def test_admin_hr_and_unlinked_employee_blocked_from_me(self):
        for actor in (self.admin, self.hr, self.unlinked_emp):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.get("/api/v1/performance/me/").status_code, 403)

    # --- Workflow transitions & notifications ---

    def test_submit_transitions_draft_to_submitted_and_notifies_employee(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.post(f"/api/v1/performance/{self.draft_review.id}/submit/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], PerformanceReview.Status.SUBMITTED)
        self.assertTrue(
            Notification.objects.filter(
                user=self.user1,
                notification_type=Notification.NotificationType.PERFORMANCE_REVIEW,
            ).exists()
        )
        # Submitting again fails cleanly
        again = self.client.post(f"/api/v1/performance/{self.draft_review.id}/submit/")
        self.assertEqual(again.status_code, 400)

    def test_employee_can_acknowledge_own_submitted_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.post(f"/api/v1/performance/{self.submitted_review.id}/acknowledge/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], PerformanceReview.Status.ACKNOWLEDGED)
        self.assertIsNotNone(resp.data["acknowledged_at"])

        # Re-acknowledging fails cleanly
        again = self.client.post(f"/api/v1/performance/{self.submitted_review.id}/acknowledge/")
        self.assertEqual(again.status_code, 400)

    def test_employee_cannot_acknowledge_another_employees_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.post(f"/api/v1/performance/{self.other_review.id}/acknowledge/")
        self.assertEqual(resp.status_code, 404)

    def test_admin_cannot_acknowledge_review(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(f"/api/v1/performance/{self.submitted_review.id}/acknowledge/")
        self.assertEqual(resp.status_code, 403)

    # --- Validation, filters & summary ---

    def test_invalid_rating_and_duplicate_period_rejected_with_400(self):
        self.client.force_authenticate(self.admin)
        bad_rating = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "review_period": "2026-Q4",
                "review_date": "2026-12-31",
                "rating": 7,
            },
            format="json",
        )
        self.assertEqual(bad_rating.status_code, 400)

        dup = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "review_period": "2026-Q1",
                "review_date": "2026-03-31",
                "rating": 4,
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 400)

    def test_summary_aggregates_and_validates_query_params(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/performance/summary/?review_period=2025-Q4")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["total_reviews"], 2)
        self.assertEqual(resp.data["average_rating"], 4.0)
        self.assertEqual(resp.data["rating_distribution"], {3: 1, 5: 1})

        by_dept = self.client.get(
            f"/api/v1/performance/summary/?department={self.dept.id}&review_period=2025-Q4"
        )
        self.assertEqual(by_dept.status_code, 200)
        self.assertEqual(by_dept.data["total_reviews"], 1)
        self.assertEqual(by_dept.data["average_rating"], 5.0)

        bad_dept = self.client.get("/api/v1/performance/summary/?department=abc")
        self.assertEqual(bad_dept.status_code, 400)
        bad_filter = self.client.get("/api/v1/performance/?employee=abc")
        self.assertEqual(bad_filter.status_code, 400)
