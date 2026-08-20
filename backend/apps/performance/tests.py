from datetime import date

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification

from .models import PerformanceReview

User = get_user_model()


def _make_employee_with_user(code, email, department=None, status=Employee.Status.ACTIVE):
    employee = Employee.objects.create(
        employee_code=code,
        name=f"Test {code}",
        email=email,
        department=department,
        date_of_joining=date(2024, 1, 1),
        salary=50000,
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


class PerformanceReviewModelTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.employee, _ = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.reviewer, _ = _make_employee_with_user("EMP002", "e2@test.com", self.dept)

    def test_rating_within_1_to_5_is_valid(self):
        review = PerformanceReview(
            employee=self.employee,
            reviewer=self.reviewer,
            rating=4,
            review_date=date(2027, 1, 15),
        )
        review.full_clean()  # should not raise

    def test_rating_of_zero_is_rejected(self):
        review = PerformanceReview(
            employee=self.employee,
            reviewer=self.reviewer,
            rating=0,
            review_date=date(2027, 1, 15),
        )
        with self.assertRaises(ValidationError):
            review.full_clean()

    def test_rating_above_five_is_rejected(self):
        review = PerformanceReview(
            employee=self.employee,
            reviewer=self.reviewer,
            rating=6,
            review_date=date(2027, 1, 15),
        )
        with self.assertRaises(ValidationError):
            review.full_clean()


class PerformanceReviewAccessAPITests(APITestCase):
    """RBAC matrix row: 'Performance reviews: Admin Full, HR Full,
    Employee View own'."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.emp2, self.user2 = _make_employee_with_user("EMP002", "e2@test.com", self.dept)
        self.admin = _make_admin()
        self.hr = _make_hr()
        self.review1 = PerformanceReview.objects.create(
            employee=self.emp1, reviewer=self.emp2, rating=4, review_date=date(2027, 1, 10)
        )
        self.review2 = PerformanceReview.objects.create(
            employee=self.emp2, reviewer=self.emp1, rating=5, review_date=date(2027, 1, 12)
        )

    def test_employee_cannot_list_all_reviews(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/performance/")
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_list_all_reviews(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.get("/api/v1/performance/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 2)

    def test_hr_can_list_all_reviews(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.get("/api/v1/performance/")
        self.assertEqual(resp.status_code, 200)

    def test_employee_me_returns_only_own_reviews_as_reviewee(self):
        """emp1 is the reviewee on review1 and the reviewer on review2 —
        /me/ should return only review1, per the 'View own' = reviewee-
        side interpretation documented in permissions.py."""
        self.client.force_authenticate(self.user1)
        resp = self.client.get("/api/v1/performance/me/")
        self.assertEqual(resp.status_code, 200)
        ids = [r["id"] for r in resp.data["results"]]
        self.assertEqual(ids, [self.review1.id])

    def test_employee_can_retrieve_own_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/performance/{self.review1.id}/")
        self.assertEqual(resp.status_code, 200)

    def test_employee_cannot_retrieve_review_where_they_are_only_reviewer(self):
        """emp1 is the reviewer (not reviewee) on review2 — still blocked,
        confirming 'own' means reviewee only."""
        self.client.force_authenticate(self.user1)
        resp = self.client.get(f"/api/v1/performance/{self.review2.id}/")
        self.assertEqual(resp.status_code, 404)

    def test_employee_cannot_create_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp2.id,
                "reviewer": self.emp1.id,
                "rating": 3,
                "review_date": "2027-02-01",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_create_review(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "reviewer": self.emp2.id,
                "rating": 3,
                "review_date": "2027-02-01",
                "feedback": "Solid quarter.",
                "goals": "Own a bigger project next cycle.",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)

    def test_hr_can_create_review(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "reviewer": self.emp2.id,
                "rating": 3,
                "review_date": "2027-02-01",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)

    def test_employee_cannot_edit_own_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.patch(
            f"/api/v1/performance/{self.review1.id}/", {"rating": 1}, format="json"
        )
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_edit_a_review(self):
        self.client.force_authenticate(self.admin)
        resp = self.client.patch(
            f"/api/v1/performance/{self.review1.id}/", {"rating": 2}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["rating"], 2)

    def test_hr_can_delete_a_review(self):
        self.client.force_authenticate(self.hr)
        resp = self.client.delete(f"/api/v1/performance/{self.review1.id}/")
        self.assertEqual(resp.status_code, 204)

    def test_employee_cannot_delete_a_review(self):
        self.client.force_authenticate(self.user1)
        resp = self.client.delete(f"/api/v1/performance/{self.review1.id}/")
        self.assertEqual(resp.status_code, 403)

    def test_reviewer_must_be_active_employee(self):
        inactive, _ = _make_employee_with_user(
            "EMP003", "e3@test.com", self.dept, status=Employee.Status.INACTIVE
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "reviewer": inactive.id,
                "rating": 3,
                "review_date": "2027-02-01",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)


class PerformanceReviewFilterAPITests(APITestCase):
    """Non-numeric-param regression coverage, same pattern as the leaves/
    attendance/payroll QA findings — checked up front here rather than
    waiting to find it live."""

    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, _ = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.emp2, _ = _make_employee_with_user("EMP002", "e2@test.com", self.dept)
        self.admin = _make_admin()
        PerformanceReview.objects.create(
            employee=self.emp1, reviewer=self.emp2, rating=4, review_date=date(2027, 3, 1)
        )
        self.client.force_authenticate(self.admin)

    def test_filter_by_valid_employee_id(self):
        resp = self.client.get(f"/api/v1/performance/?employee={self.emp1.id}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_filter_by_non_numeric_employee_id_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/performance/?employee=abc")
        self.assertEqual(resp.status_code, 400)

    def test_filter_by_non_numeric_reviewer_id_gets_clean_400_not_500(self):
        resp = self.client.get("/api/v1/performance/?reviewer=xyz")
        self.assertEqual(resp.status_code, 400)

    def test_filter_by_date_range(self):
        resp = self.client.get("/api/v1/performance/?date_from=2027-02-01&date_to=2027-03-31")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_filter_by_min_rating(self):
        resp = self.client.get("/api/v1/performance/?min_rating=5")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 0)


class PerformanceReviewNotificationTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name="Engineering", budget=100000)
        self.emp1, self.user1 = _make_employee_with_user("EMP001", "e1@test.com", self.dept)
        self.emp2, _ = _make_employee_with_user("EMP002", "e2@test.com", self.dept)
        self.admin = _make_admin()

    def test_creating_a_review_notifies_the_employee(self):
        self.client.force_authenticate(self.admin)
        self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "reviewer": self.emp2.id,
                "rating": 4,
                "review_date": "2027-04-01",
            },
            format="json",
        )
        self.assertTrue(
            Notification.objects.filter(
                user=self.user1,
                notification_type=Notification.NotificationType.PERFORMANCE_REVIEW_SCHEDULED,
            ).exists()
        )

    def test_editing_a_review_does_not_fire_a_second_notification(self):
        self.client.force_authenticate(self.admin)
        create_resp = self.client.post(
            "/api/v1/performance/",
            {
                "employee": self.emp1.id,
                "reviewer": self.emp2.id,
                "rating": 4,
                "review_date": "2027-04-01",
            },
            format="json",
        )
        review_id = create_resp.data["id"]
        self.client.patch(f"/api/v1/performance/{review_id}/", {"rating": 5}, format="json")
        self.assertEqual(
            Notification.objects.filter(
                user=self.user1,
                notification_type=Notification.NotificationType.PERFORMANCE_REVIEW_SCHEDULED,
            ).count(),
            1,
        )
