from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class PerformanceReview(models.Model):
    """Field list matches the design doc exactly. `rating` is a 1–5
    scale — not specified numerically in either design doc, but some
    bound is needed for the field to mean anything; 1–5 is the
    conventional default for this kind of review and is enforced with
    validators rather than left as an unbounded PositiveSmallInteger.
    """

    employee = models.ForeignKey(
        # PROTECT — see docs/adr/0004.
        "employees.Employee", on_delete=models.PROTECT, related_name="reviews_received"
    )
    reviewer = models.ForeignKey(
        # PROTECT too — losing the record of *who* gave a review is the
        # same audit-integrity problem as losing the review itself.
        "employees.Employee", on_delete=models.PROTECT, related_name="reviews_given"
    )
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    feedback = models.TextField(blank=True)
    goals = models.TextField(blank=True)
    review_date = models.DateField()

    class Meta:
        ordering = ["-review_date"]

    def __str__(self):
        return f"{self.employee.employee_code} — {self.review_date} ({self.rating}/5)"
