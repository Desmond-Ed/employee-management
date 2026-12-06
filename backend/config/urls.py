import redis
from django.conf import settings
from django.contrib import admin
from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from redis.exceptions import RedisError


def _check_redis():
    if getattr(settings, "CELERY_TASK_ALWAYS_EAGER", True):
        return "skipped"
    client = None
    try:
        client = redis.Redis.from_url(
            settings.CELERY_BROKER_URL,
            socket_connect_timeout=1,
            socket_timeout=1,
        )
        client.ping()
        return "ok"
    except (RedisError, OSError):
        return "unavailable"
    finally:
        if client is not None:
            client.close()


def health_check(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        db_status = "ok"
    except DatabaseError:
        db_status = "unavailable"

    redis_status = _check_redis()
    healthy = db_status == "ok" and redis_status in ("ok", "skipped")
    payload = {
        "status": "ok" if healthy else "error",
        "database": db_status,
        "redis": redis_status,
    }
    return JsonResponse(payload, status=200 if healthy else 503)


urlpatterns = [
    path("admin/", admin.site.urls),
    path("health/", health_check, name="health-check"),
    path("api/v1/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/v1/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/v1/auth/", include("apps.accounts.urls")),
    # employees.urls registers BOTH /employees/ and /departments/ itself
    # (via a DRF router), so it's mounted at the api/v1/ root rather than
    # under an /employees/ prefix — see apps/employees/urls.py.
    path("api/v1/", include("apps.employees.urls")),
    path("api/v1/attendance/", include("apps.attendance.urls")),
    path("api/v1/leaves/", include("apps.leaves.urls")),
    path("api/v1/payroll/", include("apps.payroll.urls")),
    path("api/v1/performance/", include("apps.performance.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/reports/", include("apps.reports.urls")),
    path("api/v1/audit/", include("apps.audit.urls")),
]
