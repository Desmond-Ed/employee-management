from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class PerformanceReview(models.Model):
    """Formal performance review for one employee in a given review period.

    Workflow:
      - draft:        created by Admin/HR; hidden from the employee while
                      being drafted and edited.
      - submitted:    finalized and shared with the employee (triggers a
                      notification).
      - acknowledged: employee has reviewed and acknowledged it (terminal
                      for employee workflow; Admin/HR still retain full
                      management access per the RBAC matrix).
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        ACKNOWLEDGED = "acknowledged", "Acknowledged"

    employee = models.ForeignKey(
        "employees.Employee",
        on_delete=models.CASCADE,
        related_name="performance_reviews",
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="given_reviews",
    )
    review_period = models.CharField(max_length=50)
    review_date = models.DateField()
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    goals = models.TextField(blank=True)
    strengths = models.TextField(blank=True)
    areas_for_improvement = models.TextField(blank=True)
    comments = models.TextField(blank=True)
    status = models.CharField(
        max_length=15, choices=Status.choices, default=Status.DRAFT
    )
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["employee", "review_period"],
                name="unique_employee_review_period",
            )
        ]
        ordering = ["-review_date", "-created_at"]
        indexes = [
            models.Index(fields=["status"], name="perf_review_status_idx"),
        ]

    def __str__(self):
        return f"{self.employee.employee_code} — {self.review_period} ({self.rating}/5)"
