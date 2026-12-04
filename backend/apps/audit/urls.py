from django.urls import path

from .views import AuditPlaceholderView

app_name = "audit"

urlpatterns = [
    path("", AuditPlaceholderView.as_view(), name="placeholder"),
]
