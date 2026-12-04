from rest_framework import generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .serializers import RegisterSerializer, RoleAwareTokenObtainPairSerializer, UserSerializer


class RegisterView(generics.CreateAPIView):
    """Public self-registration. Always creates an Employee-role account —
    Admin/HR roles are assigned separately by an existing Admin, never
    chosen at signup."""

    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]


class LoginView(TokenObtainPairView):
    """POST {email, password} -> {access, refresh}. Role is embedded in the
    access token claims (see RoleAwareTokenObtainPairSerializer) — the
    frontend reads it from there rather than asking the user to pick one."""

    serializer_class = RoleAwareTokenObtainPairSerializer


class RefreshView(TokenRefreshView):
    """Thin passthrough kept here (rather than pointed at directly from
    urls.py) so we have a single place to customize refresh behavior later
    (e.g. rotation/blacklisting) without touching config/urls.py."""

    pass


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)
