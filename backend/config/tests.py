import json
import os
import subprocess
import sys
from datetime import date
from unittest.mock import MagicMock, patch

import yaml
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod
from apps.payroll.tasks import notify_period_processed_task
from config import celery_app
from config.settings import (
    _DEV_FALLBACK_SECRET_KEY,
    _build_caches,
    _validate_secret_key,
)

User = get_user_model()


class HealthCheckTests(APITestCase):
    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_health_check_returns_ok_with_database_and_skipped_redis(self):
        resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "database": "ok", "redis": "skipped"})

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_health_check_executes_live_select_1_query(self):
        mock_cursor = MagicMock()
        mock_cursor.__enter__.return_value = mock_cursor
        with patch("config.urls.connection.cursor", return_value=mock_cursor):
            resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        mock_cursor.execute.assert_called_once_with("SELECT 1")

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_health_check_returns_503_when_database_unavailable(self):
        with patch("config.urls.connection.cursor", side_effect=DatabaseError("db down")):
            resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(
            resp.json(),
            {"status": "error", "database": "unavailable", "redis": "skipped"},
        )

    @override_settings(CELERY_TASK_ALWAYS_EAGER=False)
    def test_health_check_returns_ok_when_redis_reachable(self):
        with patch("config.urls.redis.Redis.from_url") as mock_from_url:
            mock_from_url.return_value.ping.return_value = True
            resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "database": "ok", "redis": "ok"})

    @override_settings(CELERY_TASK_ALWAYS_EAGER=False)
    def test_health_check_returns_503_when_redis_unavailable(self):
        from redis.exceptions import RedisError

        with patch("config.urls.redis.Redis.from_url") as mock_from_url:
            mock_from_url.return_value.ping.side_effect = RedisError("redis down")
            resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(
            resp.json(),
            {"status": "error", "database": "ok", "redis": "unavailable"},
        )


class OpenAPISchemaAndDocsTests(APITestCase):
    def test_schema_endpoint_returns_valid_openapi_schema(self):
        resp = self.client.get("/api/v1/schema/")
        self.assertEqual(resp.status_code, 200)
        schema = yaml.safe_load(resp.content)
        self.assertIn("openapi", schema)
        self.assertIn("paths", schema)
        self.assertEqual(schema["info"]["title"], "Employee Management System API")
        self.assertEqual(schema["info"]["version"], "1.0.0")
        self.assertIn("/api/v1/employees/", schema["paths"])
        self.assertIn("/api/v1/payroll/", schema["paths"])

    def test_docs_endpoint_returns_200(self):
        resp = self.client.get("/api/v1/docs/")
        self.assertEqual(resp.status_code, 200)

    def test_schema_includes_bearer_jwt_security_scheme_with_zero_warnings(self):
        from drf_spectacular.drainage import GENERATOR_STATS
        from drf_spectacular.generators import SchemaGenerator

        GENERATOR_STATS.reset()
        schema = SchemaGenerator().get_schema(request=None, public=True)
        self.assertEqual(len(GENERATOR_STATS._warn_cache), 0)
        self.assertEqual(len(GENERATOR_STATS._error_cache), 0)
        self.assertEqual(
            schema["components"]["securitySchemes"]["jwtAuth"],
            {
                "type": "http",
                "scheme": "bearer",
                "bearerFormat": "JWT",
            },
        )


class ProductionHardeningSettingsTests(APITestCase):
    def test_secret_key_guard_rejects_missing_default_and_short_keys_in_production(self):
        for bad_key in ("", _DEV_FALLBACK_SECRET_KEY, "too-short-secret-key"):
            with self.assertRaises(ImproperlyConfigured):
                _validate_secret_key(bad_key, debug=False)

        strong_key = "a-valid-production-secret-key-at-least-32-chars"
        self.assertEqual(_validate_secret_key(strong_key, debug=False), strong_key)
        self.assertEqual(
            _validate_secret_key(_DEV_FALLBACK_SECRET_KEY, debug=True),
            _DEV_FALLBACK_SECRET_KEY,
        )

    def test_build_caches_uses_redis_when_configured_or_non_eager_and_locmem_otherwise(self):
        explicit = _build_caches(
            redis_cache_url="redis://cache:6379/1",
            celery_broker_url="redis://broker:6379/0",
            celery_always_eager=True,
        )
        self.assertEqual(explicit["default"]["BACKEND"], "django.core.cache.backends.redis.RedisCache")
        self.assertEqual(explicit["default"]["LOCATION"], "redis://cache:6379/1")

        derived = _build_caches(
            redis_cache_url="",
            celery_broker_url="redis://broker:6379/0",
            celery_always_eager=False,
        )
        self.assertEqual(derived["default"]["BACKEND"], "django.core.cache.backends.redis.RedisCache")
        self.assertEqual(derived["default"]["LOCATION"], "redis://broker:6379/0")

        local = _build_caches(
            redis_cache_url="",
            celery_broker_url="redis://broker:6379/0",
            celery_always_eager=True,
        )
        self.assertEqual(local["default"]["BACKEND"], "django.core.cache.backends.locmem.LocMemCache")

    def test_production_settings_enforce_json_renderer_and_authenticated_openapi(self):
        env = os.environ.copy()
        env.update(
            {
                "DEBUG": "False",
                "SECRET_KEY": "prod-test-secret-key-that-is-well-over-32-characters",
                "ALLOWED_HOSTS": "ems.example.com",
                "DATABASE_URL": "sqlite:///:memory:",
                "CSRF_TRUSTED_ORIGINS": "https://ems.example.com, https://admin.example.com",
            }
        )
        code = (
            "import json, config.settings as s; "
            "print(json.dumps({"
            "'renderers': list(s.REST_FRAMEWORK['DEFAULT_RENDERER_CLASSES']), "
            "'serve_perms': list(s.SPECTACULAR_SETTINGS['SERVE_PERMISSIONS']), "
            "'csrf': list(s.CSRF_TRUSTED_ORIGINS)"
            "}))"
        )
        proc = subprocess.run(
            [sys.executable, "-c", code],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        result = json.loads(proc.stdout.strip())
        self.assertEqual(result["renderers"], ["rest_framework.renderers.JSONRenderer"])
        self.assertEqual(result["serve_perms"], ["rest_framework.permissions.IsAuthenticated"])
        self.assertEqual(
            result["csrf"],
            ["https://ems.example.com", "https://admin.example.com"],
        )

    def test_render_external_hostname_is_added_to_allowed_hosts(self):
        env = os.environ.copy()
        env.update(
            {
                "DEBUG": "False",
                "SECRET_KEY": "prod-test-secret-key-that-is-well-over-32-characters",
                "ALLOWED_HOSTS": "ems.example.com",
                "RENDER_EXTERNAL_HOSTNAME": "ems-backend-abcd.onrender.com",
                "DATABASE_URL": "sqlite:///:memory:",
            }
        )
        code = "import json, config.settings as s; print(json.dumps(list(s.ALLOWED_HOSTS)))"
        proc = subprocess.run(
            [sys.executable, "-c", code],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        hosts = json.loads(proc.stdout.strip())
        self.assertIn("ems.example.com", hosts)
        self.assertIn("ems-backend-abcd.onrender.com", hosts)


class CeleryPayrollTaskTests(APITestCase):
    def test_celery_app_exported(self):
        self.assertEqual(celery_app.main, "ems")

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_notify_period_processed_task_executes_eagerly(self):
        dept = Department.objects.create(name="Engineering", budget=100000)
        emp = Employee.objects.create(
            employee_code="EMP100",
            name="Test Worker",
            email="worker@test.com",
            department=dept,
            date_of_joining=date(2024, 1, 1),
            salary=50000,
        )
        user = User.objects.create_user(
            username="worker",
            email="worker@test.com",
            password="Xk9#mQp2vR7z",
            role=User.Role.EMPLOYEE,
            employee=emp,
        )
        period = PayrollPeriod.objects.create(
            month=8,
            year=2027,
            start_date=date(2027, 8, 1),
            end_date=date(2027, 8, 31),
            status=PayrollPeriod.Status.PROCESSED,
        )
        Payroll.objects.create(employee=emp, period=period, basic_salary=50000)

        result = notify_period_processed_task.delay(period.pk)
        self.assertEqual(result.get(), 1)
        self.assertTrue(
            Notification.objects.filter(
                user=user,
                notification_type=Notification.NotificationType.PAYROLL_PROCESSED,
            ).exists()
        )


class RequestIDAndStructuredLoggingTests(APITestCase):
    def test_response_includes_generated_request_id(self):
        resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        request_id = resp.headers.get("X-Request-ID")
        self.assertIsNotNone(request_id)
        self.assertEqual(len(request_id), 32)

    def test_valid_client_request_id_is_echoed(self):
        resp = self.client.get("/health/", HTTP_X_REQUEST_ID="req-abc_123.45")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("X-Request-ID"), "req-abc_123.45")

    def test_invalid_client_request_id_is_replaced(self):
        resp = self.client.get("/health/", HTTP_X_REQUEST_ID="bad id\r\nInjected: true")
        self.assertEqual(resp.status_code, 200)
        request_id = resp.headers.get("X-Request-ID")
        self.assertNotEqual(request_id, "bad id\r\nInjected: true")
        self.assertEqual(len(request_id), 32)

    def test_request_middleware_emits_structured_log_record(self):
        with self.assertLogs("ems.request", level="INFO") as captured:
            resp = self.client.get("/health/", HTTP_X_REQUEST_ID="trace-999")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(captured.records), 1)
        record = captured.records[0]
        self.assertEqual(record.request_id, "trace-999")
        self.assertEqual(record.method, "GET")
        self.assertEqual(record.path, "/health/")
        self.assertEqual(record.status_code, 200)
        self.assertIsInstance(record.duration_ms, float)

    def test_json_log_formatter_outputs_valid_json_with_structured_fields(self):
        import json
        import logging

        from config.logging import JsonLogFormatter

        formatter = JsonLogFormatter()
        record = logging.LogRecord(
            name="ems.request",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="GET /health/ 200 1.23ms",
            args=(),
            exc_info=None,
        )
        record.request_id = "trace-json-1"
        record.method = "GET"
        record.path = "/health/"
        record.status_code = 200
        record.duration_ms = 1.23

        parsed = json.loads(formatter.format(record))
        self.assertEqual(parsed["level"], "INFO")
        self.assertEqual(parsed["logger"], "ems.request")
        self.assertEqual(parsed["request_id"], "trace-json-1")
        self.assertEqual(parsed["method"], "GET")
        self.assertEqual(parsed["path"], "/health/")
        self.assertEqual(parsed["status_code"], 200)
        self.assertEqual(parsed["duration_ms"], 1.23)
