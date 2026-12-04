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
    def test_health_check_returns_ok_with_database(self):
        resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "database": "ok"})

    def test_health_check_returns_503_when_database_unavailable(self):
        with patch("config.urls.connection.ensure_connection", side_effect=DatabaseError("db down")):
            resp = self.client.get("/health/")
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.json(), {"status": "error", "database": "unavailable"})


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
