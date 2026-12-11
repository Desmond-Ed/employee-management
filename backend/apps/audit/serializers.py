from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True, default=None)
    actor_role = serializers.CharField(source="actor.role", read_only=True, default=None)
    previous_state = serializers.SerializerMethodField()
    new_state = serializers.SerializerMethodField()
    changed_fields = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor",
            "actor_email",
            "actor_role",
            "action",
            "model_name",
            "object_id",
            "object_repr",
            "changes",
            "previous_state",
            "new_state",
            "changed_fields",
            "timestamp",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.DictField(allow_null=True))
    def get_previous_state(self, obj) -> dict | None:
        changes = obj.changes or {}
        if not isinstance(changes, dict) or not changes:
            return None
        if "before" in changes and isinstance(changes["before"], dict):
            return changes["before"]
        prev = {k: v["old"] for k, v in changes.items() if isinstance(v, dict) and "old" in v}
        return prev or None

    @extend_schema_field(serializers.DictField(allow_null=True))
    def get_new_state(self, obj) -> dict | None:
        changes = obj.changes or {}
        if not isinstance(changes, dict) or not changes:
            return None
        if "after" in changes and isinstance(changes["after"], dict):
            return changes["after"]
        nxt = {k: v["new"] for k, v in changes.items() if isinstance(v, dict) and "new" in v}
        return nxt or None

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_changed_fields(self, obj) -> list[str]:
        before = self.get_previous_state(obj) or {}
        after = self.get_new_state(obj) or {}
        keys = sorted(set(before.keys()) | set(after.keys()))
        return [k for k in keys if before.get(k) != after.get(k)]
