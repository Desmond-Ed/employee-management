"""
Reports isn't in the RBAC matrix as its own row — every report here
aggregates data across employees (headcount by department, leave
trends, payroll totals), which is exactly the kind of cross-employee
visibility the matrix reserves for Admin/HR everywhere else (payroll:
'View payroll: Admin All, HR All, Employee Own only'; performance:
'Admin Full, HR Full'). Extending that same default here, not inventing
a new policy — flagged since it's not literally written down for this
app specifically.
"""

from apps.accounts.permissions import IsAdminOrHR


class ReportsPermission(IsAdminOrHR):
    """Thin subclass so reports/views.py reads as owning its own
    permission class, same convention as every other app — while
    actually just being IsAdminOrHR."""

