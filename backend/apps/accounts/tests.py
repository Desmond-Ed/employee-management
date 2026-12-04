from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class RegistrationTests(APITestCase):
    def test_register_creates_employee_role_account(self):
        resp = self.client.post(
            "/api/v1/auth/register/",
            {"email": "new@test.com", "username": "newuser", "password": "Xk9#mQp2vR7z"},
        )
        self.assertEqual(resp.status_code, 201)
        user = User.objects.get(email="new@test.com")
        self.assertEqual(user.role, User.Role.EMPLOYEE)

    def test_register_ignores_client_supplied_role(self):
        """Privilege escalation check: role isn't a field on
        RegisterSerializer at all, so even an explicit 'role': 'admin' in
        the payload must not elevate the created account."""
        resp = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": "sneaky@test.com",
                "username": "sneaky",
                "password": "Xk9#mQp2vR7z",
                "role": "admin",
            },
        )
        self.assertEqual(resp.status_code, 201)
        user = User.objects.get(email="sneaky@test.com")
        self.assertEqual(user.role, User.Role.EMPLOYEE)

    def test_register_rejects_common_password(self):
        resp = self.client.post(
            "/api/v1/auth/register/",
            {"email": "weak@test.com", "username": "weakuser", "password": "password"},
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("password", resp.data)

    def test_register_rejects_all_numeric_password(self):
        resp = self.client.post(
            "/api/v1/auth/register/",
            {"email": "weak2@test.com", "username": "weakuser2", "password": "12345678"},
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("password", resp.data)

    def test_register_rejects_password_similar_to_username(self):
        resp = self.client.post(
            "/api/v1/auth/register/",
            {"email": "johnsmith55@test.com", "username": "johnsmith55", "password": "johnsmith55"},
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("password", resp.data)

    def test_register_rejects_duplicate_email(self):
        User.objects.create_user(username="existing", email="dup@test.com", password="Xk9#mQp2vR7z")
        resp = self.client.post(
            "/api/v1/auth/register/",
            {"email": "dup@test.com", "username": "different", "password": "Xk9#mQp2vR7z"},
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("email", resp.data)


class LoginAndMeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="jane", email="jane@test.com", password="Xk9#mQp2vR7z", role=User.Role.HR
        )

    def test_login_returns_role_in_token_claims(self):
        resp = self.client.post(
            "/api/v1/auth/login/", {"email": "jane@test.com", "password": "Xk9#mQp2vR7z"}
        )
        self.assertEqual(resp.status_code, 200)
        # Decode without verifying signature/expiry — just confirm the
        # claims landed where the frontend expects them.
        import jwt as pyjwt

        payload = pyjwt.decode(str(resp.data["access"]), options={"verify_signature": False})
        self.assertEqual(payload["role"], "hr")
        self.assertEqual(payload["email"], "jane@test.com")

    def test_login_rejects_wrong_password(self):
        resp = self.client.post(
            "/api/v1/auth/login/", {"email": "jane@test.com", "password": "wrongpassword"}
        )
        self.assertEqual(resp.status_code, 401)

    def test_me_requires_authentication(self):
        resp = self.client.get("/api/v1/auth/me/")
        self.assertEqual(resp.status_code, 401)

    def test_me_returns_current_user(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.get("/api/v1/auth/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["email"], "jane@test.com")
        self.assertEqual(resp.data["role"], "hr")


class RefreshTokenBlacklistTests(APITestCase):
    """Regression test for the Phase 3 review finding: BLACKLIST_AFTER_ROTATION
    was configured but silently a no-op because token_blacklist wasn't in
    INSTALLED_APPS. This pins the fix so it can't quietly regress."""

    def setUp(self):
        self.user = User.objects.create_user(
            username="jane", email="jane@test.com", password="Xk9#mQp2vR7z"
        )

    def test_rotated_refresh_token_is_blacklisted(self):
        login = self.client.post(
            "/api/v1/auth/login/", {"email": "jane@test.com", "password": "Xk9#mQp2vR7z"}
        )
        original_refresh = login.data["refresh"]

        first = self.client.post("/api/v1/auth/refresh/", {"refresh": original_refresh})
        self.assertEqual(first.status_code, 200)

        reused = self.client.post("/api/v1/auth/refresh/", {"refresh": original_refresh})
        self.assertEqual(reused.status_code, 401)
        self.assertEqual(reused.data["detail"], "Token is blacklisted")


class SuperuserRoleTests(APITestCase):
    def test_create_superuser_defaults_role_to_admin(self):
        su = User.objects.create_superuser(
            username="root", email="root@test.com", password="Xk9#mQp2vR7z"
        )
        self.assertEqual(su.role, User.Role.ADMIN)
        self.assertTrue(su.is_superuser)
        self.assertTrue(su.is_staff)


class TestSchemaAndHealth(APITestCase):
    def test_health_check_reports_database_ok(self):
        resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "database": "ok"})

    def test_openapi_schema_returns_valid_document(self):
        resp = self.client.get("/api/schema/")
        self.assertEqual(resp.status_code, 200)
        import yaml

        schema = yaml.safe_load(resp.content)
        self.assertIn("openapi", schema)
        self.assertIn("paths", schema)
        self.assertEqual(schema["info"]["title"], "Employee Management System API")
