from rest_framework.routers import DefaultRouter

from .views import LeaveViewSet

app_name = "leaves"

router = DefaultRouter()
router.register("", LeaveViewSet, basename="leave")

urlpatterns = router.urls
