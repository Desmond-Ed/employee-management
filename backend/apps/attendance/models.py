from datetime import datetime
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import models


class Attendance(models.Model):
    class Status(models.TextChoices):
        PRESENT = "present", "Present"
        ABSENT = "absent", "Absent"
        HALF_DAY = "half_day", "Half day"
        LEAVE = "leave", "Leave"

    # Standard workday length used to derive `overtime` from `working_hours`
    # on save(). This is a Phase 4 assumption, not something specified in
    # the design doc — flagging it here since it's an actual business rule
    # a real deployment might need to tune (e.g. per-department, or via a
    # settings value instead of a hardcoded constant).
    STANDARD_WORKDAY_HOURS = Decimal("8.00")

    employee = models.ForeignKey(
        "employees.Employee",
        # PROTECT, not CASCADE: attendance history is fact data that
        # monthly reports (and Phase 8 dashboards) depend on. Deleting
        # an Employee shouldn't silently erase their attendance record —
        # see docs/adr/0004. Employees who've left should be
        # deactivated (status=inactive), not hard-deleted.
        on_delete=models.PROTECT,
        related_name="attendance_records",
    )
    date = models.DateField()
    check_in = models.TimeField(null=True, blank=True)
    check_out = models.TimeField(null=True, blank=True)
    working_hours = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    overtime = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PRESENT)

    # v2 additions: check-in/out metadata
    location = models.CharField(max_length=255, null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        # unique_together enforces "no duplicate check-in for the same day"
        # at the DB level — a second Attendance row for the same
        # (employee, date) simply can't exist.
        unique_together = ("employee", "date")
        ordering = ["-date"]

    def __str__(self):
        return f"{self.employee.employee_code} — {self.date}"

    def clean(self):
        # "no check-out before check-in" — the other half of the
        # validation pair called out in the design doc. Model-level
        # clean() is defense-in-depth for paths that don't go through the
        # check-out API view (Django admin edits, direct ORM use); the
        # view also checks this explicitly to return a clean 400 instead
        # of a Django ValidationError.
        if self.check_in and self.check_out and self.check_out <= self.check_in:
            raise ValidationError({"check_out": "Check-out time must be after check-in time."})

    def save(self, *args, **kwargs):
        self.clean()
        if self.check_in and self.check_out:
            dt_in = datetime.combine(self.date, self.check_in)
            dt_out = datetime.combine(self.date, self.check_out)
            hours = Decimal((dt_out - dt_in).total_seconds()) / Decimal(3600)
            self.working_hours = hours.quantize(Decimal("0.01"))
            self.overtime = max(Decimal("0.00"), self.working_hours - self.STANDARD_WORKDAY_HOURS)
        super().save(*args, **kwargs)
