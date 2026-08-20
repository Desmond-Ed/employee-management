from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.reports.dashboard import DashboardSummaryView


def health_check(request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("health/", health_check, name="health-check"),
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
    # Sibling of /reports/, not nested under it — matches the design
    # doc's API list where dashboard/summary is its own top-level route.
    path("api/v1/dashboard/summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    # Phase 8: auto-generated OpenAPI schema + Swagger UI, per the
    # process doc ("no hand-maintained API docs to go stale").
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]
