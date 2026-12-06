from django.contrib.auth import get_user_model
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import filters, generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .permissions import IsAdmin
from .serializers import (
    AdminUserCreateSerializer,
    AdminUserSerializer,
    ChangePasswordSerializer,
    LogoutSerializer,
    RegisterSerializer,
    RoleAwareTokenObtainPairSerializer,
    UserProfileUpdateSerializer,
    UserSerializer,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    """Public self-registration. Always creates an Employee-role account —
    Admin/HR roles are assigned separately by an existing Admin, never
    chosen at signup."""

    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth_register"


class LoginView(TokenObtainPairView):
    """POST {email, password} -> {access, refresh}. Role is embedded in the
    access token claims (see RoleAwareTokenObtainPairSerializer) — the
    frontend reads it from there rather than asking the user to pick one."""

    serializer_class = RoleAwareTokenObtainPairSerializer
    throttle_scope = "auth_login"


class RefreshView(TokenRefreshView):
    """Thin passthrough kept here (rather than pointed at directly from
    urls.py) so we have a single place to customize refresh behavior later
    (e.g. rotation/blacklisting) without touching config/urls.py."""

    throttle_scope = "auth_refresh"


class LogoutView(APIView):
    """Blacklist the supplied refresh token to log out the current session."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=LogoutSerializer, responses={204: None})
    def post(self, request):
        refresh = request.data.get("refresh")
        if not isinstance(refresh, str) or not refresh.strip():
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            RefreshToken(refresh).blacklist()
        except TokenError:
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data)

    @extend_schema(request=UserProfileUpdateSerializer, responses=UserSerializer)
    def patch(self, request):
        serializer = UserProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    """Self-service password change for the authenticated user."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "auth_change_password"

    @extend_schema(
        request=ChangePasswordSerializer,
        responses={200: {"type": "object", "properties": {"detail": {"type": "string"}}}},
    )
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response({"detail": "Password updated successfully."}, status=status.HTTP_200_OK)


class UserManagementViewSet(viewsets.ModelViewSet):
    """Admin-only user management (list, retrieve, create, partial_update)."""

    permission_classes = [IsAdmin]
    http_method_names = ["get", "post", "patch", "head", "options"]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["role", "is_active"]
    search_fields = ["email", "username", "first_name", "last_name"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return User.objects.none()
        return User.objects.select_related("employee").order_by("email")

    def get_serializer_class(self):
        if self.action == "create":
            return AdminUserCreateSerializer
        return AdminUserSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        user = User.objects.select_related("employee").get(pk=user.pk)
        headers = self.get_success_headers(serializer.data)
        return Response(AdminUserSerializer(user).data, status=status.HTTP_201_CREATED, headers=headers)

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if instance.pk == request.user.pk:
            new_role = serializer.validated_data.get("role", instance.role)
            new_is_active = serializer.validated_data.get("is_active", instance.is_active)
            if new_role != User.Role.ADMIN or new_is_active is False:
                return Response(
                    {"detail": "You cannot demote or deactivate your own admin account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        self.perform_update(serializer)
        return Response(serializer.data)
