# ADR 0001: Backend framework (Django + DRF over Node/Express)

## Status
Accepted

## Context
The system is relational and foreign-key-heavy (Employee, Department,
Attendance, Leave, Payroll, PerformanceReview all reference each other
and are queried in aggregate for reports/dashboards). Two stacks were
considered: Node/Express + Sequelize, and Django + Django REST Framework.

## Decision
Use Django + DRF, PostgreSQL, React (Vite) frontend.

Reasons:
- Django admin gives a working internal back-office UI for free, which is
  useful for Admin/HR data fixes before custom screens exist for
  everything.
- Django's Groups/permissions system maps directly onto the
  Admin/HR/Employee role model, rather than hand-rolled RBAC
  middleware.
- Django's migration system is more mature than Sequelize's, which
  matters given how much of this schema evolves across the phased
  build (LeaveBalance, PayrollPeriod added in v2).
- DRF serializers unify validation and shaping in one layer.

## Consequences
- Team/future contributors need Python + Django familiarity, not just
  JS, which is an acceptable tradeoff for a project also aligned with an
  AI-engineering direction.
- Frontend and backend are different languages, so there's no code
  sharing between them (already true even in the Node version, since
  the frontend is React either way).
