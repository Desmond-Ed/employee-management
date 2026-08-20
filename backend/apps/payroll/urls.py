from rest_framework.routers import DefaultRouter

from .views import PayrollPeriodViewSet, PayrollViewSet

app_name = "payroll"

router = DefaultRouter()
# "periods" registered before the empty prefix so its routes take
# precedence over PayrollViewSet's catch-all detail pattern.
router.register("periods", PayrollPeriodViewSet, basename="payroll-period")
router.register("", PayrollViewSet, basename="payroll")

urlpatterns = router.urls
