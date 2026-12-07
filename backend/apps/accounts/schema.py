from drf_spectacular.extensions import OpenApiAuthenticationExtension


class AuditAwareJWTAuthenticationScheme(OpenApiAuthenticationExtension):
    """Expose AuditAwareJWTAuthentication as standard HTTP Bearer JWT in OpenAPI."""

    target_class = "apps.accounts.authentication.AuditAwareJWTAuthentication"
    name = "jwtAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
        }
