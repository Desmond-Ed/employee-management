from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Notification

User = get_user_model()


class NotificationScopingAndActionsTests(APITestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(username="a", email="a@test.com", password="pw12345")
        self.user_b = User.objects.create_user(username="b", email="b@test.com", password="pw12345")
        self.n1 = Notification.objects.create(
            user=self.user_a, message="msg1", notification_type=Notification.NotificationType.LEAVE_APPLIED
        )
        self.n2 = Notification.objects.create(
            user=self.user_b, message="msg2", notification_type=Notification.NotificationType.LEAVE_APPLIED
        )

    def test_list_scoped_to_requesting_user_only(self):
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.get("/api/v1/notifications/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)
        self.assertEqual(resp.data["results"][0]["id"], self.n1.id)

    def test_cannot_retrieve_another_users_notification(self):
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.get(f"/api/v1/notifications/{self.n2.id}/")
        self.assertEqual(resp.status_code, 404)

    def test_unread_count(self):
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.get("/api/v1/notifications/unread-count/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["unread_count"], 1)

    def test_mark_read(self):
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.patch(f"/api/v1/notifications/{self.n1.id}/mark-read/")
        self.assertEqual(resp.status_code, 200)
        self.n1.refresh_from_db()
        self.assertTrue(self.n1.is_read)

    def test_cannot_mark_another_users_notification_read(self):
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.patch(f"/api/v1/notifications/{self.n2.id}/mark-read/")
        self.assertEqual(resp.status_code, 404)
        self.n2.refresh_from_db()
        self.assertFalse(self.n2.is_read)

    def test_mark_all_read_only_affects_own_notifications(self):
        Notification.objects.create(
            user=self.user_a, message="msg3", notification_type=Notification.NotificationType.LEAVE_APPROVED
        )
        self.client.force_authenticate(user=self.user_a)
        resp = self.client.patch("/api/v1/notifications/mark-all-read/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["marked_read"], 2)

        self.n2.refresh_from_db()
        self.assertFalse(self.n2.is_read)  # user_b's notification untouched
