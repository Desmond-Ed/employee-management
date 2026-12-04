from django.urls import path

from .views import ReportsPlaceholderView

app_name = "reports"

urlpatterns = [
    path("", ReportsPlaceholderView.as_view(), name="placeholder"),
]
