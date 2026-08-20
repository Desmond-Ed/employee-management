from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """Read-only representation used by /auth/me/. Role is exposed but
    never writable through this serializer."""

    class Meta:
        model = User
        fields = ("id", "email", "username", "first_name", "last_name", "role")
        read_only_fields = fields


class RegisterSerializer(serializers.ModelSerializer):
    # min_length is a fast fail; the real check is validate_password()
    # below, which runs Django's configured AUTH_PASSWORD_VALIDATORS
    # (common-password, all-numeric, similarity-to-user-attributes,
    # minimum length). Without calling that explicitly, DRF has no idea
    # those validators exist — they were configured in settings.py but
    # silently never invoked; a password like "password" or "12345678"
    # was passing right through.
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ("email", "username", "password", "first_name", "last_name")
        # Deliberately NOT including `role` here: role assignment is an
        # Admin-only action performed after account creation (or via a
        # separate admin-only endpoint), never chosen by the registering
        # user. Self-registration always defaults to Role.EMPLOYEE.

    def validate_password(self, value):
        # Runs against a throwaway unsaved User built from the other
        # submitted fields, so UserAttributeSimilarityValidator can check
        # the password against email/username/name the same way it would
        # for a real user.
        temp_user = User(
            email=self.initial_data.get("email", ""),
            username=self.initial_data.get("username", ""),
            first_name=self.initial_data.get("first_name", ""),
            last_name=self.initial_data.get("last_name", ""),
        )
        try:
            validate_password(value, user=temp_user)
        except DjangoValidationError as exc:
            # Django's validator raises its own ValidationError; DRF only
            # renders a clean 400 for its own exception type, so translate
            # rather than let this surface as an unhandled 500.
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.role = User.Role.EMPLOYEE
        user.set_password(password)
        user.save()
        return user


class RoleAwareTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Adds role/email to the JWT payload so the frontend can route to the
    correct dashboard immediately after login without an extra /me/ call."""

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["email"] = user.email
        return token
