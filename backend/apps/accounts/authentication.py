from rest_framework_simplejwt.authentication import JWTAuthentication

from apps.audit.services import set_audit_actor


class AuditAwareJWTAuthentication(JWTAuthentication):
    """JWT authentication that binds the authenticated user as the current audit actor."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            set_audit_actor(result[0])
        return result
