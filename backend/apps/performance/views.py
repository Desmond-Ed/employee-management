from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView


class PerformancePlaceholderView(APIView):
    """Placeholder so apps/performance/urls.py has something real to point at
    during Phase 1. Replace with real ViewSets in the phase that owns
    this app."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"app": "performance", "status": "not yet implemented"})
