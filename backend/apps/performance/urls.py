from django.urls import path

from .views import PerformancePlaceholderView

app_name = "performance"

urlpatterns = [
    path("", PerformancePlaceholderView.as_view(), name="placeholder"),
]
