from rest_framework.routers import DefaultRouter

from .views import PerformanceReviewViewSet

app_name = "performance"

router = DefaultRouter()
router.register("", PerformanceReviewViewSet, basename="performance-review")

urlpatterns = router.urls
