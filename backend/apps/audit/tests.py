from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class AuditPermissionTests(APITestCase):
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

    def test_admin_can_access_audit(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/api/v1/audit/")
        self.assertEqual(resp.status_code, 200)

    def test_hr_and_employee_forbidden_from_audit(self):
        self.client.force_authenticate(user=self.hr)
        self.assertEqual(self.client.get("/api/v1/audit/").status_code, 403)
        self.client.force_authenticate(user=self.emp)
        self.assertEqual(self.client.get("/api/v1/audit/").status_code, 403)
