# Employee Management System

A role-based Employee Management Platform — Django + DRF backend, React
(Vite) frontend, PostgreSQL. Three roles (Admin, HR, Employee) share one
codebase; role is read from the authenticated user's account, never
selected manually.

Single-tenant by design for now. See `docs/adr/` for the reasoning behind
the key architectural decisions.

## Stack

- **Backend**: Django + Django REST Framework, PostgreSQL, SimpleJWT auth
- **Frontend**: React (Vite), Axios, React Router
- **Local dev**: Docker Compose (Django + Postgres + React)
- **CI**: GitHub Actions — lint, test, build on every push/PR

Redis + Celery are intentionally **not** part of Phase 1–7 — deferred to
Phase 8 for background jobs (payroll batches, PDF generation, scheduled
reports). See `docs/adr/` if that changes.

## Project structure

```
employee-management/
├── backend/
│   ├── config/              # settings, root urls, wsgi/asgi
│   └── apps/
│       ├── accounts/         # custom User model, JWT auth, permissions
│       ├── employees/        # Employee, Department
│       ├── attendance/
│       ├── leaves/           # Leave, LeaveBalance
│       ├── payroll/          # Payroll, PayrollPeriod
│       ├── performance/
│       ├── notifications/
│       ├── reports/          # cross-module aggregation & export
│       └── audit/            # AuditLog + signals
├── frontend/
│   └── src/
│       ├── components/
│       ├── layouts/
│       ├── pages/
│       ├── dashboards/       # AdminDashboard, HRDashboard, EmployeeDashboard
│       ├── services/         # api.js (axios+JWT), authService.js
│       ├── hooks/
│       └── context/          # AuthContext
├── docs/adr/                 # Architecture Decision Records
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Local development

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up --build
```

- Backend: http://localhost:8000 (health check at `/health/`)
- Frontend: http://localhost:5173
- Postgres: localhost:5432 (`ems_user` / `ems_password` / `ems_db` — dev only)

### Without Docker

**Backend**
```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
export $(cat .env | xargs)   # or use direnv/python-dotenv
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

**Frontend**
```bash
cd frontend
npm install
npm run dev
```

## API

Versioned under `/api/v1/`:

```
/api/v1/auth/           register, login, refresh, me
/api/v1/employees/
/api/v1/attendance/
/api/v1/leaves/
/api/v1/payroll/
/api/v1/performance/
/api/v1/notifications/
/api/v1/reports/
/api/v1/audit/
```

`departments/` and `employees/` are also live (see below). Everything else
is currently a placeholder — each app is installed, migratable, and
routed, with real models/views landing in the phase that owns it (see
"Build plan" below).

```
/api/v1/departments/          Admin: full CRUD. HR: read only. Employee: no access.
/api/v1/employees/            Admin/HR: full CRUD (HR can't delete). Employee: read own record only.
/api/v1/employees/me/         Employee's own record, without knowing its id.
  ?search=<name/email/code>   Admin/HR only (Employee list is pre-scoped to self)
  ?department=<id>&status=&designation=

/api/v1/attendance/           Admin/HR only (Employee uses /me/ instead). Filters: employee, status, department, date_from, date_to.
/api/v1/attendance/me/        Employee's own attendance history (same filters).
/api/v1/attendance/check-in/  POST, Employee self-service. 400 if already checked in today.
/api/v1/attendance/check-out/ POST, Employee self-service. 400 if not checked in, or already checked out.
/api/v1/attendance/report/monthly/?month=&year=&department=&employee=
                               Admin/HR only. Per-employee days present/absent/half-day/leave + total hours/overtime, built with ORM aggregation (single query).

NOTE: generic POST/PUT/PATCH/DELETE on /api/v1/attendance/ (i.e. manual
correction outside the check-in/out flow) is Admin-only. This is not in
the RBAC matrix — it's an addition for realistic correction workflows,
called out explicitly in the code and tests rather than assumed silently.

/api/v1/leaves/                Employee: apply (POST), cancel (PATCH .../cancel/), own history (/me/).
                                Admin/HR: list, approve/reject (PATCH .../approve/ /reject/).
/api/v1/leaves/balance/?employee=&year=
                                Employee: own balance only (no query params needed). Admin/HR: any employee via ?employee=.

/api/v1/payroll/periods/       Admin/HR: list/create/retrieve. Admin only: delete (draft-only), edit dates (draft-only).
/api/v1/payroll/periods/{id}/generate/    POST, Admin/HR. Idempotent batch-creates Payroll rows for active employees. draft/processing only.
/api/v1/payroll/periods/{id}/process/     POST, Admin/HR. processing -> processed; locks rows; notifies affected employees.
/api/v1/payroll/periods/{id}/mark-paid/   POST, Admin/HR. processed -> paid (terminal).
/api/v1/payroll/                Admin/HR: list all, filterable (employee, period, department, year, month).
/api/v1/payroll/me/             Employee: own payroll history.
/api/v1/payroll/{id}/           Admin/HR: retrieve any. Employee: own only (404, not 403, for others' rows).
                                 Manual create/edit: Admin only, and only while the row's period is draft/processing.
/api/v1/payroll/{id}/slip/      GET, PDF payslip. Owner or Admin/HR.

/api/v1/performance/            Admin/HR: full CRUD, filterable (employee, department, reviewer, status, review_period, rating). Employee: own submitted/acknowledged only.
/api/v1/performance/me/         Employee: own submitted/acknowledged reviews.
/api/v1/performance/{id}/submit/       POST, Admin/HR. draft -> submitted; notifies employee.
/api/v1/performance/{id}/acknowledge/  POST, Employee (owner only). submitted -> acknowledged.
/api/v1/performance/summary/?department=&review_period=
                                       GET, Admin/HR. Total reviews, average rating, rating distribution.

/api/v1/reports/dashboard-summary/     GET, authenticated. Role-scoped KPIs (Admin/HR org-wide; Employee own record only).
/api/v1/reports/employees/             GET, Admin/HR. JSON or CSV (?export=csv). Filters: department, status.
/api/v1/reports/attendance/            GET, Admin/HR. JSON or CSV (?export=csv). Filters: month, year, department.
/api/v1/reports/leaves/                GET, Admin/HR. JSON or CSV (?export=csv). Filters: year, status, leave_type.
/api/v1/reports/payroll/               GET, Admin/HR. JSON or CSV (?export=csv). Filters: period, year, month.

/api/v1/audit/                         GET, Admin only (read-only). Audit trail for Employee, Department, Leave, Payroll.
/api/schema/ & /api/docs/              OpenAPI 3 schema & Swagger UI (drf-spectacular).

NOTE: net_salary, gross_salary, and total_deductions are computed
properties, never stored columns — see docs/adr/0002. Payroll doesn't
have its own status field; the owning PayrollPeriod's status is the
single source of truth for where a payroll run is in its lifecycle.
```

## Testing

```bash
cd backend && pytest
cd frontend && npm run lint && npm run build
```

## Build plan (8 phases)

| Phase | Scope | Status |
|---|---|---|
| 1 | Django, DRF, Postgres, React, Docker, CORS, env config, Git, CI | ✅ |
| 2 | Custom User, JWT (login/refresh), Groups/roles, RBAC skeleton | ✅ folded into Phase 1 |
| 3 | Employee + Department CRUD, search, filtering, pagination | ✅ |
| 4 | Attendance: check-in/out, validation rules, monthly reports | ✅ |
| 5 | Leave: apply/cancel/approve/reject, LeaveBalance, notifications | ✅ |
| 6 | Payroll: PayrollPeriod workflow, computed net salary, PDF payslip | ✅ |
| 7 | Performance reviews | ✅ |
| 8 | Dashboards, reports module, audit log, Celery/Redis, testing, deployment | ✅ this commit |

## QA pass (Phase 5)

A dedicated adversarial review of the Phase 5 surface (and one check that
swept back into Phase 4), rather than re-verifying what already passed.
Two real bugs found and fixed, plus a defense-in-depth gap closed:

1. **Race condition on leave approval (concurrency, not just logic).**
   `approve()`/`reject()` read `Leave.status` then wrote it, and
   `approve()` read `LeaveBalance.remaining_days` then wrote it — no
   locking. Two concurrent approvals (the same request twice, or two
   different pending requests against the same employee/leave_type/year)
   could both pass the balance check before either commit, letting
   `used_days` exceed `allocated_days`. Fixed with
   `transaction.atomic()` + `select_for_update()` on both the `Leave`
   and `LeaveBalance` rows, re-checking status after the lock is
   acquired (double-checked locking). This is correctness-critical on
   Postgres (production); sqlite doesn't have real row-level locking, so
   the unit suite can't prove the race is closed — that's flagged
   explicitly in `apps/leaves/tests.py` rather than claimed as covered.
   Added a same-pool test that two separate leave requests can't
   jointly overdraw a balance even without concurrency.
2. **Unhandled 500 on malformed query params — found in `leaves`, then
   found to already exist in `attendance` from Phase 4.** Confirmed
   live: `GET /api/v1/leaves/balance/?employee=abc` crashed with a raw
   Django `ValueError` traceback (500) instead of a 400, because the
   query param goes straight into an ORM FK filter unvalidated. Fixed
   in `leaves` (`employee`, `year` params) and, since the same
   `int(request.query_params.get(...))` pattern was pre-existing in
   `attendance/report/monthly/` (`month`, `year`, `department`,
   `employee` params), fixed there too rather than only where it was
   first noticed. 7 new regression tests across both apps.

Also re-ran and confirmed clean: full `ruff check .`, `makemigrations
--check`, `manage.py check`, frontend lint + build. Full suite after
fixes: **90/90 passing** (up from 85 pre-fix, from the new regression
tests).

## Phase 5 notes: Leave

New apps wired up: `leaves` (Leave, LeaveBalance) and `notifications`
(Notification — was a placeholder through Phases 1–4, now a real,
scoped-to-self inbox).

**Endpoints**
```
POST   /api/v1/leaves/                    Employee — apply
PATCH  /api/v1/leaves/{id}/cancel/        Employee — own, pending only
GET    /api/v1/leaves/me/                 Employee — own history
GET    /api/v1/leaves/                    Admin, HR
PATCH  /api/v1/leaves/{id}/approve/       Admin, HR
PATCH  /api/v1/leaves/{id}/reject/        Admin, HR
GET    /api/v1/leaves/balance/            Employee: own. Admin/HR: ?employee=<id>

GET    /api/v1/notifications/             own inbox, ?is_read= filter
GET    /api/v1/notifications/unread-count/
PATCH  /api/v1/notifications/{id}/mark-read/
PATCH  /api/v1/notifications/mark-all-read/
```

**Business rules implemented, matching the design docs exactly:**
- LeaveBalance decrements on **approval only**, never on application —
  directly tested (`test_balance_not_decremented_on_application_only_on_approval`).
- Approving a leave that would exceed the employee's remaining balance
  for that leave type/year is blocked with a 400, not silently allowed
  to go negative.
- `net_salary`-style computed field: `LeaveBalance.remaining_days` is a
  property (`allocated_days - used_days`), never stored.
- Leave applied → notify HR/Admin, fired via a Django signal
  (`apps/leaves/signals.py`, `post_save` on `Leave`) — event-driven per
  design doc Section 8, not called manually from the apply view.

**Explicit additions beyond the spec (flagged, not silent):**
- `Leave.Status` adds `CANCELLED` — the design doc's status enum only
  lists pending/approved/rejected, but a `/cancel/` endpoint is
  explicitly in the API list on both docs, so cancellation needs
  somewhere to land.
- Overlap prevention: an employee can't hold two pending/approved leave
  requests covering the same dates. Enforced at both the serializer
  (clean 400) and `Leave.clean()` (model-layer defense-in-depth,
  covers races and non-API paths like the Django admin) — same
  two-layer pattern as Attendance's duplicate-check-in guard.
- Unpaid leave (`leave_type=unpaid`) does **not** draw down a
  `LeaveBalance` on approval — a standard payroll convention, not
  stated in either design doc. Flagged rather than assumed silently.
- Approve/reject notifications are created directly in the view, not
  via a signal like the "applied" notification — `post_save` alone
  can't distinguish "created" from "transitioned pending→approved"
  without extra pre-save bookkeeping, so the simpler approach is used
  and the asymmetry is documented in `leaves/signals.py`.
- Generic PUT/PATCH/DELETE on a `Leave` row outside apply/cancel/
  approve/reject is Admin-only — not in either RBAC matrix, same
  reasoning as the attendance app's manual-correction case.

**Frontend**: unchanged this phase — dashboards remain the Phase 1
routing-proof stubs. Per the design doc's phase table, the dashboard/
leave UI is Phase 8 scope; Phases 3–5 have all been backend-only,
verified via automated tests and live `curl` smoke tests rather than
UI screens.

**Verified this phase:**
- Full live smoke test: apply → HR gets notified → overlap blocked →
  approve without balance blocked (400) → balance allocated → approve
  succeeds → balance decrements correctly → employee gets notified →
  re-approve blocked → cancel-after-approval blocked.
- 35 new automated tests (29 leaves + 6 notifications), all passing.
- Full suite: **82/82 passing**. `ruff check .` clean.
  `makemigrations --check` clean.

## Phase 6 notes: Payroll

New app wired up: `payroll` (PayrollPeriod, Payroll). See
[`docs/adr/0002-payroll-net-salary-and-batch-workflow.md`](docs/adr/0002-payroll-net-salary-and-batch-workflow.md)
for the two design decisions made explicit before writing this app:
`net_salary` as a computed property (not stored), and what each
`PayrollPeriod.status` transition actually locks/allows.

**Endpoints**
```
POST   /api/v1/payroll/periods/                Admin, HR — create (draft)
GET    /api/v1/payroll/periods/                Admin, HR
POST   /api/v1/payroll/periods/{id}/generate/  Admin, HR — idempotent batch-create
POST   /api/v1/payroll/periods/{id}/process/   Admin, HR — locks rows, notifies employees
POST   /api/v1/payroll/periods/{id}/mark-paid/ Admin, HR — terminal
DELETE /api/v1/payroll/periods/{id}/           Admin only, draft only

GET    /api/v1/payroll/                        Admin, HR — all rows, filterable
GET    /api/v1/payroll/me/                      Employee — own history
GET    /api/v1/payroll/{id}/                    Owner, or Admin/HR
GET    /api/v1/payroll/{id}/slip/               PDF payslip — owner, or Admin/HR
POST/PATCH /api/v1/payroll/{id}/                Admin only — manual correction, draft/processing periods only
```

**Business rules implemented, matching the design docs:**
- `net_salary = gross_salary - total_deductions`, computed as a Python
  property on every access — never a stored column, so it can't drift
  out of sync with its inputs. Same pattern as
  `LeaveBalance.remaining_days`.
- Payroll generation is a **batch operation against a `PayrollPeriod`**,
  not a per-employee action — `POST .../generate/` creates a `Payroll`
  row for every active employee that doesn't already have one for that
  period, seeded from `Employee.salary` as `basic_salary`.
- `draft → processing → processed → paid`, enforced server-side at every
  transition (can't skip states, can't generate on a processed period,
  can't edit a row once its period is processed).
- Payroll period processed → notify affected employees, event-driven
  (fired inline in the `process()` action — see ADR 0002's note on why
  this isn't a signal, same reasoning as the leave approve/reject case
  in Phase 5).

**Explicit additions/interpretations beyond the spec (flagged, not
silent):**
- The exact meaning of each of the four `PayrollPeriod` states isn't
  spelled out in either design doc — documented as an explicit
  interpretation in ADR 0002 rather than assumed.
- `Payroll` has no `status` field of its own (unlike v1's per-row
  status) — the owning `PayrollPeriod.status` is the single source of
  truth, avoiding two status fields that could disagree.
- Manual create/edit of an individual `Payroll` row outside generate/
  process is Admin-only, blocked once the period is processed/paid —
  not in the RBAC matrix, same reasoning as attendance/leave's
  manual-correction precedent.
- Generating twice (e.g. a new employee joins mid-cycle) is safe and
  idempotent by design — existing rows are never touched.

**PDF payslips**: generated in-memory with reportlab (Platypus), streamed
directly from the view — nothing written to disk, no file cleanup
concern. Visually verified via a rendered PNG preview during manual
testing (earnings table, deductions table, net salary banner, all
figures correct against the underlying `Payroll` row).

**Frontend**: unchanged this phase — same as Phases 3–5, backend-only,
verified via automated tests and live `curl`/PDF smoke tests. Dashboard/
payroll UI remains Phase 8 scope per the design doc's phase table.

**Verified this phase:**
- Full live smoke test against a running dev server: Employee blocked
  from creating a period (403) → Admin creates one (draft) → HR
  generates (draft→processing, 2 rows, seeded from employee salary) →
  re-generate is a no-op (idempotency) → Admin manually adjusts one
  row's bonus/tax → HR blocked from the same manual edit (403, matrix
  scoping) → HR processes (processing→processed, locks rows, fires
  notification) → Admin blocked from editing a locked row (400) → HR
  blocked from re-generating a processed period (400) → Employee
  blocked from mark-paid (403) → Admin marks paid → employee's
  notification inbox confirms the `payroll_processed` event → payslip
  PDF downloaded and rendered (figures cross-checked against the API
  response) → employee blocked from another employee's payslip (404).
- 41 new automated tests (`apps/payroll/tests.py`): model math
  (gross/net/deductions), full workflow state machine, RBAC boundaries
  (list/retrieve/edit/generate/process/mark-paid/delete), query-param
  validation (non-numeric `employee`/`period` → clean 400, not 500 —
  regression-tested up front against the Phase 5 QA pattern rather than
  waiting to find it live), and payslip PDF access control.
- Full suite: **131/131 passing** (up from 90). `ruff check .` clean on
  all new/changed files. `manage.py check` clean. Migrations generated
  cleanly (`payroll.0001_initial`,
  `notifications.0002_alter_notification_notification_type` for the new
  `payroll_processed` notification type).

## QA pass (Phases 1–4)

A dedicated review pass beyond the per-phase reviews, run against the full
Phase 1–4 codebase. Two real bugs found and fixed:

1. **Password validators were silently bypassed at registration.**
   `AUTH_PASSWORD_VALIDATORS` was configured in settings (common-password,
   all-numeric, similarity-to-user-attributes, minimum length) but
   `RegisterSerializer` never called Django's `validate_password()` —
   only a bare `min_length=8` ran. Confirmed live: `"password"` and
   `"12345678"` were both accepted. Fixed by calling
   `django.contrib.auth.password_validation.validate_password()`
   explicitly in `RegisterSerializer.validate_password()`, built against
   a throwaway `User` instance so the similarity check has
   email/username to compare against. Verified: common/numeric/
   username-similar passwords now correctly return 400; strong passwords
   still succeed.
2. **`accounts` app had zero automated test coverage** despite being the
   most security-sensitive part of the system (JWT auth, registration,
   role embedding). Added `apps/accounts/tests.py` — 11 tests covering
   registration (including a privilege-escalation check: a client
   sending `"role": "admin"` in the registration payload still gets
   created as `employee`), login/`/me/`, and a regression test pinning
   the Phase 3 refresh-token-blacklist fix so it can't silently regress.

Also ran and confirmed clean:
- `manage.py makemigrations --check` — no missing migrations
- `manage.py check --deploy` — only flags expected production-hardening
  items appropriately deferred to Phase 8 (HSTS, SSL redirect, secure
  cookies, a real `SECRET_KEY`); nothing wrong for local/dev
- Full `pytest` suite: **47/47 passing** across accounts, employees, and
  attendance
- `ruff check .` clean
- Frontend `npm run lint` (oxlint) and `npm run build` clean
- `requirements.txt` verified to match installed packages exactly (no
  drift)

Checked and confirmed *not* a bug: Employee `salary` is visible to
Admin/HR on every employee record (list and retrieve) — this is
intentional, since HR is the role that enters/edits salary, and an
Employee's own view is already scoped to their own record only via the
RBAC tests in `apps/employees/tests.py`.

## Architecture Decision Records

Significant, expensive-to-reverse decisions are recorded in `docs/adr/`
(context → decision → consequences).
- [`0001-django-over-node.md`](docs/adr/0001-django-over-node.md)
- [`0002-payroll-net-salary-and-batch-workflow.md`](docs/adr/0002-payroll-net-salary-and-batch-workflow.md)
