from datetime import date
from unittest.mock import patch

import yaml
from django.contrib.auth import get_user_model
from django.db import DatabaseError
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.employees.models import Department, Employee
from apps.notifications.models import Notification
from apps.payroll.models import Payroll, PayrollPeriod
from apps.payroll.tasks import notify_period_processed_task
from config import celery_app

User = get_user_model()


class HealthCheckTests(APITestCase):
    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_health_check_returns_ok_with_database_and_skipped_redis(self):
        resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "database": "ok", "redis": "skipped"})

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_health_check_returns_503_when_database_unavailable(self):
        with patch("config.urls.connection.ensure_connection", side_effect=DatabaseError("db down")):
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
