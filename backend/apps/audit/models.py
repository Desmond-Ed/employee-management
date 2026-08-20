from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    """Matches the v2 design doc's schema exactly. Populated via signals
    (see signals.py), not manually logged in every view — keeps coverage
    consistent instead of dependent on remembering to log it per-endpoint.

    Scope is deliberately narrow: Employee, Department, Leave, Payroll
    only — the design doc's own explicit pushback (Section 12) argues
    against logging every model change via signals on all domain models
    ("thorough but will generate a lot of noise fast"), recommending
    exactly these four as the set where "who changed this and when"
    actually matters for an enterprise system. Followed here rather than
    auditing everything.

    No field-level diff/before-after payload — `description` is a plain
    human-readable summary, not a structured changeset. That's a real
    scope cut (field-level history is its own feature, closer to
    django-simple-history territory), noted here rather than silently
    implied by the schema.
    """

    class Action(models.TextChoices):
        CREATED = "created", "Created"
        UPDATED = "updated", "Updated"
        DELETED = "deleted", "Deleted"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=10, choices=Action.choices)
    entity = models.CharField(max_length=100)
    entity_id = models.PositiveIntegerField()
    description = models.TextField()
    timestamp = models.DateTimeField(auto_now_add=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-timestamp"]
        indexes = [
            models.Index(fields=["entity", "entity_id"]),
            models.Index(fields=["-timestamp"]),
        ]

    def __str__(self):
        return f"{self.entity}#{self.entity_id} {self.action} @ {self.timestamp}"
