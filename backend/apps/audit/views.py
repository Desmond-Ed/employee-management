from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, mixins, viewsets

from apps.accounts.permissions import IsAdmin

from .filters import AuditLogFilter
from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Read-only per the design doc: 'View audit log: Admin Yes, HR No,
    Employee No'. Not even HR gets this — audit trail visibility is
    narrower than the general Admin/HR split used everywhere else in
    the project, so it's IsAdmin directly rather than reusing an
    Admin-or-HR permission class."""

    permission_classes = [IsAdmin]
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.select_related("user")
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = AuditLogFilter
    ordering_fields = ["timestamp"]
