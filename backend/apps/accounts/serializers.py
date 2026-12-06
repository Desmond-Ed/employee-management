from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


def _validate_user_password(password, user_data):
    temp_user = User(
        email=user_data.get("email", ""),
        username=user_data.get("username", ""),
        first_name=user_data.get("first_name", ""),
        last_name=user_data.get("last_name", ""),
    )
    try:
        validate_password(password, user=temp_user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(list(exc.messages)) from exc
    return password


class UserSerializer(serializers.ModelSerializer):
    """Read-only representation used by /auth/me/. Role is exposed but
    never writable through this serializer."""

    class Meta:
        model = User
        fields = ("id", "email", "username", "first_name", "last_name", "role")
        read_only_fields = fields


class UserProfileUpdateSerializer(serializers.ModelSerializer):
    """Self-service profile serializer for PATCH /auth/me/. Only first_name
    and last_name are writable; role, email, employee, and account flags are
    never accepted from client input."""

    first_name = serializers.CharField(
        required=False, allow_blank=True, max_length=150, trim_whitespace=True
    )
    last_name = serializers.CharField(
        required=False, allow_blank=True, max_length=150, trim_whitespace=True
    )

    class Meta:
        model = User
        fields = ("first_name", "last_name")

    def update(self, instance, validated_data):
        update_fields = []
        for field in ("first_name", "last_name"):
            if field in validated_data:
                setattr(instance, field, validated_data[field])
                update_fields.append(field)
        if update_fields:
            instance.save(update_fields=update_fields)
        return instance


class AdminUserSerializer(serializers.ModelSerializer):
    """Admin-only user management representation."""

    employee_code = serializers.CharField(
        source="employee.employee_code", read_only=True, default=None
    )
    employee_name = serializers.CharField(source="employee.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "username",
            "first_name",
            "last_name",
            "role",
            "employee",
            "employee_code",
            "employee_name",
            "is_active",
            "date_joined",
        )
        read_only_fields = ("id", "date_joined", "employee_code", "employee_name")


class AdminUserCreateSerializer(serializers.ModelSerializer):
    """Admin-only user creation serializer with password validation."""

    password = serializers.CharField(write_only=True, min_length=8)
    role = serializers.ChoiceField(
        choices=User.Role.choices, default=User.Role.EMPLOYEE, required=False
    )
    is_active = serializers.BooleanField(default=True, required=False)

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "username",
            "password",
            "first_name",
            "last_name",
            "role",
            "employee",
            "is_active",
            "date_joined",
        )
        read_only_fields = ("id", "date_joined")

    def validate_password(self, value):
        return _validate_user_password(value, self.initial_data)

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate_new_password(self, value):
        user = self.context["request"].user
        try:
            validate_password(value, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def validate(self, attrs):
        if attrs.get("current_password") == attrs.get("new_password"):
            raise serializers.ValidationError(
                {"new_password": "New password must differ from current password."}
            )
        return attrs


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
        return _validate_user_password(value, self.initial_data)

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
