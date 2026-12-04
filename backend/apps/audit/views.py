from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdmin


class AuditPlaceholderView(APIView):
    """Placeholder so apps/audit/urls.py has something real to point at
    during Phase 1. Replace with real ViewSets in the phase that owns
    this app."""

    permission_classes = [IsAdmin]

    def get(self, request):
        return Response({"app": "audit", "status": "not yet implemented"})
