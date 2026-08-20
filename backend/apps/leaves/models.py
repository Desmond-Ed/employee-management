from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Leave(models.Model):
    class LeaveType(models.TextChoices):
        CASUAL = "casual", "Casual"
        SICK = "sick", "Sick"
        PAID = "paid", "Paid"
        UNPAID = "unpaid", "Unpaid"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        # CANCELLED isn't in the design doc's status enum (it only lists
        # pending/approved/rejected), but a /cancel/ endpoint is explicitly
        # in the API list on both design docs — cancellation has to land
        # in *some* status, so this is an addition to close that gap
        # rather than silently overloading REJECTED for it.
        CANCELLED = "cancelled", "Cancelled"

    employee = models.ForeignKey(
        # PROTECT, not CASCADE: same reasoning as attendance — see
        # docs/adr/0004. This is what fix #3 (the approved-leave lock)
        # was protecting against at the row level; PROTECT closes the
        # same hole at the Employee-deletion level.
        "employees.Employee", on_delete=models.PROTECT, related_name="leaves"
    )
    leave_type = models.CharField(max_length=10, choices=LeaveType.choices)
    start_date = models.DateField()
    end_date = models.DateField()
    reason = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    applied_on = models.DateTimeField(auto_now_add=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="leaves_decided",
    )
    # Not in the original field list either — added so the API can show
    # "when was this decided" rather than only "when was this applied
    # for". Null until approve/reject actually happens.
    decided_on = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-applied_on"]

    def __str__(self):
        return f"{self.employee.employee_code} — {self.leave_type} ({self.start_date} to {self.end_date})"

    @property
    def days_requested(self):
        return (self.end_date - self.start_date).days + 1

    def clean(self):
        if self.end_date < self.start_date:
            raise ValidationError({"end_date": "End date must be on or after start date."})

        # Overlap check: not called out in the design doc, but leaving it
        # out would let an employee hold two pending/approved leave
        # requests covering the same days — an obvious real-world bug.
        # Model-level clean() is the defense-in-depth layer here (same
        # pattern as Attendance.clean()); the view/serializer does the
        # same check up front for a clean 400.
        if self.employee_id and self.start_date and self.end_date:
            overlapping = (
                Leave.objects.filter(
                    employee_id=self.employee_id,
                    status__in=[self.Status.PENDING, self.Status.APPROVED],
                    start_date__lte=self.end_date,
                    end_date__gte=self.start_date,
                )
                .exclude(pk=self.pk)
                .exists()
            )
            if overlapping:
                raise ValidationError(
                    "This employee already has a pending or approved leave request "
                    "that overlaps these dates."
                )

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)


class LeaveBalance(models.Model):
    employee = models.ForeignKey(
        # PROTECT — see docs/adr/0004.
        "employees.Employee", on_delete=models.PROTECT, related_name="leave_balances"
    )
    leave_type = models.CharField(max_length=10, choices=Leave.LeaveType.choices)
    year = models.IntegerField()
    allocated_days = models.DecimalField(max_digits=5, decimal_places=1, default=Decimal("0.0"))
    used_days = models.DecimalField(max_digits=5, decimal_places=1, default=Decimal("0.0"))

    class Meta:
        unique_together = ("employee", "leave_type", "year")
        ordering = ["-year", "leave_type"]

    def __str__(self):
        return f"{self.employee.employee_code} — {self.leave_type} {self.year}"

    @property
    def remaining_days(self):
        # Computed, not stored — exactly per the design doc, same
        # reasoning as Payroll.net_salary not being a raw input field.
        return self.allocated_days - self.used_days
