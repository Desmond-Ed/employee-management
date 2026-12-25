from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.payroll.models import Payroll, PayrollPeriod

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
        # Decode without verifying signature/expiry; just confirm the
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


class LogoutTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="logoutuser", email="logout@test.com", password="Xk9#mQp2vR7z"
        )

    def test_logout_requires_authentication(self):
        resp = self.client.post("/api/v1/auth/logout/", {"refresh": "dummy"})
        self.assertEqual(resp.status_code, 401)

    def test_logout_blacklists_refresh_token(self):
        login = self.client.post(
            "/api/v1/auth/login/", {"email": "logout@test.com", "password": "Xk9#mQp2vR7z"}
        )
        self.assertEqual(login.status_code, 200)
        access = login.data["access"]
        refresh = login.data["refresh"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        logout_resp = self.client.post("/api/v1/auth/logout/", {"refresh": refresh})
        self.assertEqual(logout_resp.status_code, 204)

        self.client.credentials()
        refresh_resp = self.client.post("/api/v1/auth/refresh/", {"refresh": refresh})
        self.assertEqual(refresh_resp.status_code, 401)

    def test_logout_rejects_invalid_or_empty_token(self):
        self.client.force_authenticate(user=self.user)
        for payload in ({}, {"refresh": ""}, {"refresh": "   "}, {"refresh": 123}, {"refresh": "bad.tok"}):
            resp = self.client.post("/api/v1/auth/logout/", payload, format="json")
            self.assertEqual(resp.status_code, 400)
            self.assertIn("detail", resp.data)


class UserManagementTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin_u",
            email="admin_u@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.ADMIN,
            first_name="Ada",
            last_name="Admin",
        )
        self.hr = User.objects.create_user(
            username="hr_u",
            email="hr_u@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.HR,
        )
        self.emp_user = User.objects.create_user(
            username="emp_u",
            email="emp_u@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.EMPLOYEE,
        )
        self.employee = Employee.objects.create(
            employee_code="EMP900",
            name="Linked Employee",
            email="linked@test.com",
            date_of_joining=date(2025, 1, 1),
            salary=50000,
        )

    def test_unauthenticated_gets_401(self):
        self.assertEqual(self.client.get("/api/v1/auth/users/").status_code, 401)

    def test_hr_and_employee_get_403(self):
        for non_admin in (self.hr, self.emp_user):
            self.client.force_authenticate(user=non_admin)
            self.assertEqual(self.client.get("/api/v1/auth/users/").status_code, 403)
            self.assertEqual(
                self.client.post(
                    "/api/v1/auth/users/",
                    {
                        "email": "x@test.com",
                        "username": "x",
                        "password": "Xk9#mQp2vR7z",
                        "role": "hr",
                    },
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.get(f"/api/v1/auth/users/{self.emp_user.pk}/").status_code, 403
            )
            self.assertEqual(
                self.client.patch(
                    f"/api/v1/auth/users/{self.emp_user.pk}/", {"is_active": False}
                ).status_code,
                403,
            )

    def test_admin_can_list_filter_and_search_users(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/api/v1/auth/users/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 3)

        by_role = self.client.get("/api/v1/auth/users/?role=hr")
        self.assertEqual(by_role.status_code, 200)
        self.assertEqual(by_role.data["count"], 1)
        self.assertEqual(by_role.data["results"][0]["email"], "hr_u@test.com")

        by_search = self.client.get("/api/v1/auth/users/?search=Ada")
        self.assertEqual(by_search.status_code, 200)
        self.assertEqual(by_search.data["count"], 1)

    def test_admin_can_create_and_patch_user(self):
        self.client.force_authenticate(user=self.admin)
        create_resp = self.client.post(
            "/api/v1/auth/users/",
            {
                "email": "created_hr@test.com",
                "username": "created_hr",
                "password": "Xk9#mQp2vR7z",
                "first_name": "Created",
                "last_name": "HR",
                "role": "hr",
                "employee": self.employee.pk,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, 201)
        self.assertEqual(create_resp.data["role"], "hr")
        self.assertEqual(create_resp.data["employee"], self.employee.pk)
        self.assertEqual(create_resp.data["employee_code"], "EMP900")
        self.assertEqual(create_resp.data["employee_name"], "Linked Employee")
        user_id = create_resp.data["id"]

        patch_resp = self.client.patch(
            f"/api/v1/auth/users/{user_id}/",
            {"role": "employee", "is_active": False},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.data["role"], "employee")
        self.assertFalse(patch_resp.data["is_active"])

        active_filter = self.client.get("/api/v1/auth/users/?is_active=false")
        self.assertEqual(active_filter.status_code, 200)
        self.assertEqual(active_filter.data["count"], 1)
        self.assertEqual(active_filter.data["results"][0]["id"], user_id)

        del_resp = self.client.delete(f"/api/v1/auth/users/{user_id}/")
        self.assertEqual(del_resp.status_code, 405)

    def test_admin_cannot_demote_or_deactivate_self(self):
        self.client.force_authenticate(user=self.admin)
        demote = self.client.patch(
            f"/api/v1/auth/users/{self.admin.pk}/", {"role": "hr"}, format="json"
        )
        self.assertEqual(demote.status_code, 400)
        self.assertEqual(
            demote.data["detail"], "You cannot demote or deactivate your own admin account."
        )

        deactivate = self.client.patch(
            f"/api/v1/auth/users/{self.admin.pk}/", {"is_active": False}, format="json"
        )
        self.assertEqual(deactivate.status_code, 400)
        self.assertEqual(
            deactivate.data["detail"], "You cannot demote or deactivate your own admin account."
        )

        ok_patch = self.client.patch(
            f"/api/v1/auth/users/{self.admin.pk}/", {"first_name": "Updated"}, format="json"
        )
        self.assertEqual(ok_patch.status_code, 200)
        self.assertEqual(ok_patch.data["first_name"], "Updated")


class ChangePasswordTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="pwuser",
            email="pwuser@test.com",
            password="OldPassword#99",
            role=User.Role.EMPLOYEE,
        )

    def test_change_password_requires_authentication(self):
        resp = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "OldPassword#99", "new_password": "NewStrong#Password99"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_change_password_rejects_wrong_current_password(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "WrongPassword#1", "new_password": "NewStrong#Password99"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("current_password", resp.data)

    def test_change_password_enforces_password_validators(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "OldPassword#99", "new_password": "password"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("new_password", resp.data)

    def test_change_password_rejects_same_password(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "OldPassword#99", "new_password": "OldPassword#99"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("new_password", resp.data)

    def test_change_password_updates_credentials(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "OldPassword#99", "new_password": "NewStrong#Password99"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewStrong#Password99"))
        self.assertFalse(self.user.check_password("OldPassword#99"))


class SeedEmsDataCommandTests(APITestCase):
    @override_settings(DEBUG=True)
    def test_seed_ems_data_is_idempotent(self):
        call_command("seed_ems_data")
        self.assertEqual(Department.objects.count(), 3)
        self.assertEqual(Employee.objects.count(), 3)
        self.assertEqual(User.objects.filter(email__endswith="@ems.local").count(), 3)
        self.assertEqual(PayrollPeriod.objects.count(), 1)
        self.assertEqual(Payroll.objects.count(), 3)

        # Running a second time must not duplicate records.
        call_command("seed_ems_data")
        self.assertEqual(Department.objects.count(), 3)
        self.assertEqual(Employee.objects.count(), 3)
        self.assertEqual(User.objects.filter(email__endswith="@ems.local").count(), 3)
        self.assertEqual(Payroll.objects.count(), 3)

    @override_settings(DEBUG=False)
    def test_seed_ems_data_blocks_production_without_force(self):
        with self.assertRaises(CommandError):
            call_command("seed_ems_data")

        call_command("seed_ems_data", force=True)
        self.assertEqual(Employee.objects.count(), 3)

    def test_seed_ems_data_is_idempotent_across_consecutive_days(self):
        day_one = date(2026, 12, 13)
        day_two = day_one + timedelta(days=1)
        target = "apps.accounts.management.commands.seed_ems_data.timezone.localdate"
        with patch(target, return_value=day_one):
            call_command("seed_ems_data", force=True)
        with patch(target, return_value=day_two):
            call_command("seed_ems_data", force=True)
        self.assertEqual(Employee.objects.count(), 3)


class ProfileUpdateTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="profileuser",
            email="profile@example.com",
            password="OldPassword#99",
            first_name="Initial",
            last_name="Name",
            role=User.Role.EMPLOYEE,
        )

    def test_patch_me_requires_authentication(self):
        resp = self.client.patch(
            "/api/v1/auth/me/",
            {"first_name": "Updated"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_patch_me_updates_first_and_last_name_and_trims_whitespace(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.patch(
            "/api/v1/auth/me/",
            {"first_name": "  Ada  ", "last_name": "  Lovelace  "},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["first_name"], "Ada")
        self.assertEqual(resp.data["last_name"], "Lovelace")
        self.assertEqual(resp.data["role"], User.Role.EMPLOYEE)

        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "Ada")
        self.assertEqual(self.user.last_name, "Lovelace")

    def test_patch_me_blocks_privilege_escalation_and_protected_fields(self):
        self.client.force_authenticate(user=self.user)
        resp = self.client.patch(
            "/api/v1/auth/me/",
            {
                "first_name": "Grace",
                "role": User.Role.ADMIN,
                "is_active": False,
                "is_staff": True,
                "is_superuser": True,
                "email": "hacked@test.com",
                "employee": 999,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["first_name"], "Grace")
        self.assertEqual(resp.data["role"], User.Role.EMPLOYEE)
        self.assertEqual(resp.data["email"], "profile@example.com")

        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "Grace")
        self.assertEqual(self.user.role, User.Role.EMPLOYEE)
        self.assertTrue(self.user.is_active)
        self.assertFalse(self.user.is_staff)
        self.assertFalse(self.user.is_superuser)
        self.assertEqual(self.user.email, "profile@example.com")
        self.assertIsNone(self.user.employee)


class AuthThrottleTests(APITestCase):
    def test_login_endpoint_is_rate_limited(self):
        for _ in range(5):
            resp = self.client.post(
                "/api/v1/auth/login/",
                {"email": "missing@example.com", "password": "WrongPassword#1"},
                format="json",
            )
            self.assertEqual(resp.status_code, 401)

        throttled = self.client.post(
            "/api/v1/auth/login/",
            {"email": "missing@example.com", "password": "WrongPassword#1"},
            format="json",
        )
        self.assertEqual(throttled.status_code, 429)

    def test_register_endpoint_is_rate_limited(self):
        for idx in range(5):
            resp = self.client.post(
                "/api/v1/auth/register/",
                {
                    "username": f"throttleuser{idx}",
                    "email": f"throttle{idx}@example.com",
                    "password": "Strong#Password99",
                    "first_name": "Throttle",
                    "last_name": "User",
                },
                format="json",
            )
            self.assertEqual(resp.status_code, 201)

        throttled = self.client.post(
            "/api/v1/auth/register/",
            {
                "username": "throttleuser5",
                "email": "throttle5@example.com",
                "password": "Strong#Password99",
                "first_name": "Throttle",
                "last_name": "User",
            },
            format="json",
        )
        self.assertEqual(throttled.status_code, 429)

    def test_change_password_endpoint_is_rate_limited(self):
        user = User.objects.create_user(
            username="pwthrottle",
            email="pwthrottle@example.com",
            password="OldPassword#99",
            role=User.Role.EMPLOYEE,
        )
        self.client.force_authenticate(user=user)
        for _ in range(5):
            resp = self.client.post(
                "/api/v1/auth/change-password/",
                {"current_password": "WrongPassword#1", "new_password": "NewStrong#Password99"},
                format="json",
            )
            self.assertEqual(resp.status_code, 400)

        throttled = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "WrongPassword#1", "new_password": "NewStrong#Password99"},
            format="json",
        )
        self.assertEqual(throttled.status_code, 429)
