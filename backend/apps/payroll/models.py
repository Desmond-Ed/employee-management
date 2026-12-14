from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class PayrollPeriod(models.Model):
    """A batch payroll run for one calendar month.

    Per the v2 design doc, payroll generation is a batch operation against
    a period rather than a per-employee action; this model is what makes
    that possible. `Payroll` rows FK into a period instead of carrying raw
    month/year fields (the v1 shape), which is what actually enables the
    draft -> processing -> processed -> paid workflow below.

    Status meaning (an explicit interpretation, since the design doc names the
    four states but doesn't spell out exactly what each transition does,
    so this is documented here rather than left implicit):
      - draft:      period exists, no Payroll rows generated yet.
      - processing: Payroll rows have been generated for every active
                    employee; HR can still review/adjust individual rows
                    (bonus, deductions, etc.) before locking them in.
      - processed:  rows are locked (no further edits to amounts); this
                    is the "payroll run is final" state. processed_by/
                    processed_at are set on this transition, not on
                    generate(), since generation can happen more than
                    once (idempotently) while still in draft/processing.
      - paid:       terminal state, disbursed. No further transitions.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PROCESSING = "processing", "Processing"
        PROCESSED = "processed", "Processed"
        PAID = "paid", "Paid"

    month = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(12)])
    year = models.PositiveSmallIntegerField(validators=[MinValueValidator(1900), MaxValueValidator(9999)])
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    processed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="payroll_periods_processed",
    )
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ("month", "year")
        ordering = ["-year", "-month"]
        indexes = [
            models.Index(fields=["status"], name="payroll_period_status_idx"),
        ]

    def __str__(self):
        return f"{self.year}-{self.month:02d} ({self.status})"


class Payroll(models.Model):
    """One employee's payroll line for one period.

    Field list matches the v2 design doc's expanded payroll breakdown.
    `net_salary` is deliberately NOT a stored field, for the same reasoning as
    `LeaveBalance.remaining_days`: a computed money value that's derived
    from other stored fields is a property, not a raw input, so there's
    no way for it to drift out of sync with its inputs. See the
    `gross_salary` / `net_salary` properties below.
    """

    employee = models.ForeignKey(
        "employees.Employee", on_delete=models.CASCADE, related_name="payroll_records"
    )
    period = models.ForeignKey(
        PayrollPeriod, on_delete=models.CASCADE, related_name="payroll_records"
    )

    _non_negative = [MinValueValidator(Decimal("0.00"))]

    basic_salary = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    housing_allowance = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    transport_allowance = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    medical_allowance = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    bonus = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    overtime_pay = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )

    tax = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    pension = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )
    other_deductions = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"), validators=_non_negative
    )

    generated_on = models.DateTimeField(auto_now_add=True)
    updated_on = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("employee", "period")
        ordering = ["-period__year", "-period__month", "employee__employee_code"]

    def __str__(self):
        return f"{self.employee.employee_code} - {self.period}"

    @property
    def gross_salary(self):
        return (
            self.basic_salary
            + self.housing_allowance
            + self.transport_allowance
            + self.medical_allowance
            + self.bonus
            + self.overtime_pay
        )

    @property
    def total_deductions(self):
        return self.tax + self.pension + self.other_deductions

    @property
    def net_salary(self):
        return self.gross_salary - self.total_deductions
