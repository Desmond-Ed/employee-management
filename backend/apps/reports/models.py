# The reports app deliberately owns no models — it's a read-only
# aggregation surface over employees/attendance/leaves/payroll (see
# apps/reports/views.py), matching the design doc's own framing of
# `reports` as a cross-cutting concern rather than a domain app.
