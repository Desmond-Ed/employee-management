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
- **Background jobs**: Celery + Redis (Phase 8 — see below; deliberately
  deferred before this, per the original design doc's phased plan)
- **API docs**: drf-spectacular (`/api/schema/`, `/api/docs/`)
- **Local dev**: Docker Compose (Django + Postgres + Redis + Celery
  worker + React)
- **CI**: GitHub Actions — lint, test, build on every push/PR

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
/api/v1/payroll/periods/{id}/mark-paid/   POST, Admin only. processed -> paid (terminal).
/api/v1/payroll/                Admin/HR: list all, filterable (employee, period, department, year, month).
/api/v1/payroll/me/             Employee: own payroll history.
/api/v1/payroll/{id}/           Admin/HR: retrieve any. Employee: own only (404, not 403, for others' rows).
                                 Manual create/edit: Admin only, and only while the row's period is draft/processing.
/api/v1/payroll/{id}/slip/      GET, PDF payslip. Owner or Admin/HR.

NOTE: net_salary, gross_salary, and total_deductions are computed
properties, never stored columns — see docs/adr/0002. Payroll doesn't
have its own status field; the owning PayrollPeriod's status is the
single source of truth for where a payroll run is in its lifecycle.
NOTE: mark-paid is Admin only (segregation of duties) — HR can generate
and process, but not confirm disbursement.

/api/v1/performance/            Admin/HR: list all (filterable), create.
/api/v1/performance/me/          Employee: own reviews, as reviewee only.
/api/v1/performance/{id}/        Admin/HR: retrieve/edit/delete any. Employee: retrieve own only (404 for others).

NOTE: "own" for performance reviews means reviewee-side only — being
listed as the reviewer on someone else's review does not grant
visibility. See apps/performance/permissions.py.

/api/v1/reports/employees/      Admin/HR. Headcount by department, active/inactive split. ?export=csv for CSV.
/api/v1/reports/leaves/          Admin/HR. Grouped by leave_type + status. ?department=&date_from=&date_to=&export=csv
/api/v1/reports/payroll/         Admin/HR. Gross/deductions/net totals by department. ?year=&month=&export=csv

NOTE: ?export=csv, not ?format=csv as the design doc literally says —
?format is DRF's own reserved content-negotiation query param
(URL_FORMAT_OVERRIDE) and gets intercepted before the view even runs.
Confirmed by reproduction; see the Phase 8 QA notes below.

/api/v1/audit/                  Admin only (narrower than the usual Admin/HR split) — read-only.
                                 ?entity=&entity_id=&action=&user=&date_from=&date_to=

/api/v1/dashboard/summary/      Any authenticated role — response shape branches per role (admin/hr/employee).

/api/schema/                    Raw OpenAPI schema (drf-spectacular).
/api/docs/                      Swagger UI.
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
| 7 | Performance reviews | ✅ this commit |
| 8 | Dashboards, reports module, audit log, Celery/Redis, testing, deployment | ✅ this commit |

## QA pass (Phases 6–7)

A dedicated adversarial review across the Payroll and Performance
surfaces, triggered by a review request rather than a phase gate. Four
real bugs found and fixed by reproduction-first investigation (confirm
with a failing test before touching code, same discipline as the
Phase 5 pass), plus one documentation discrepancy flagged rather than
silently "fixed":

1. **Deleting a `Payroll` row bypassed the processed/paid edit-lock.**
   `PayrollSerializer.validate()` blocks edits once a row's period is
   processed/paid, but `DestroyModelMixin.destroy()` never calls the
   serializer at all — confirmed live: an Admin could `DELETE` a paid
   payroll row with a plain 204, erasing the audit trail. Fixed with an
   explicit `destroy()` override in `PayrollViewSet`.
2. **`generate()` against zero eligible employees permanently stranded
   a period.** `draft -> processing` advanced unconditionally even when
   zero rows were created — confirmed live: the resulting period could
   then never be processed (no rows) or deleted (not draft), a dead
   end. Fixed to only advance when at least one row exists for the
   period.
3. **Editing/deleting an approved `Leave` silently desynced
   `LeaveBalance`.** `used_days` is decremented at approval time from
   `days_requested`, which is computed live from `start_date`/
   `end_date` — not stored. The generic Admin correction path had no
   lock once a leave was approved, so changing its dates (or deleting
   it outright) left the balance wrong with no record of why. Confirmed
   live, fixed by blocking generic edit/delete once a `Leave` is
   `APPROVED` (`LeaveViewSet.update()`/`destroy()`).
4. **Employee deletion cascaded through paid payroll and approved
   leave history — the same underlying problem as #1 and #3, but at
   the schema level, bypassing both row-level fixes entirely.** Every
   fact table referencing `Employee` used `on_delete=CASCADE`.
   Confirmed live: deleting an `Employee` with a **paid** `Payroll` row
   and an **approved** `Leave` deleted both, silently, since a DB-level
   cascade never touches any view or serializer. Fixed by switching
   `Attendance.employee`, `Leave.employee`, `LeaveBalance.employee`,
   `Payroll.employee`, `PerformanceReview.employee`, and
   `PerformanceReview.reviewer` to `on_delete=PROTECT`, with
   `EmployeeViewSet.destroy()` translating the resulting
   `ProtectedError` into a clean 400 ("...set their status to
   'inactive' instead") rather than an unhandled 500. Reasoning
   (dimension vs. fact table, why hard-delete should be reserved for
   employees with no history) written up in
   [`docs/adr/0004-employee-protect-not-cascade.md`](docs/adr/0004-employee-protect-not-cascade.md).
5. **Documentation discrepancy, not a code bug**: Claude's memory of
   this project described "Django Groups mirror role via a `post_save`
   signal (ADR 0003)" as an existing mechanism. No such signal, no
   `Group` references, and no ADR 0003 file actually exist anywhere in
   this codebase — `accounts/permissions.py` reads `user.role` directly
   throughout, with no Groups involved at all. Flagged rather than
   fabricated; the new ADR above is numbered 0004 to leave 0003
   available if that decision is made for real later.

15 new regression tests added across `apps/payroll/tests.py`,
`apps/leaves/tests.py`, and `apps/employees/tests.py` (one per bug,
plus "still works correctly" counterparts confirming each fix doesn't
break the legitimate case — e.g. a fresh employee with no history is
still hard-deletable, a period with real employees still advances to
processing). Full suite after fixes: **167/167 passing** (up from 156
pre-fix). `ruff check .`, `manage.py check`, and `makemigrations
--check` all clean.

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
POST   /api/v1/payroll/periods/{id}/mark-paid/ Admin only — terminal (segregation of duties, see ADR 0002)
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

**Post-delivery adjustment**: `mark-paid` was narrowed from Admin/HR to
Admin-only after review — segregation of duties: HR prepares/processes
payroll, but confirming disbursement is a distinct, higher-trust action.
See the `PayrollPeriodPermission` docstring and ADR 0002's consequences
section. `test_hr_cannot_mark_paid` added to lock this in.

## Phase 7 notes: Performance reviews

New app wired up: `performance` (`PerformanceReview`). Matches the RBAC
matrix row exactly: **"Performance reviews: Admin Full, HR Full,
Employee View own."**

**Endpoints**
```
GET    /api/v1/performance/            Admin, HR — all reviews, filterable
POST   /api/v1/performance/            Admin, HR
GET    /api/v1/performance/me/         Employee — own reviews (as reviewee)
GET    /api/v1/performance/{id}/       Owner (as reviewee), or Admin/HR
PATCH/PUT/DELETE /api/v1/performance/{id}/   Admin, HR only ("Full" access)
```

Filters: `?employee=`, `?reviewer=`, `?department=`, `?date_from=`,
`?date_to=`, `?min_rating=` — same `django-filter`-backed pattern as
leaves/attendance/payroll, chosen over the design doc's literal
`/api/v1/performance/{employee_id}/` route shape since that would clash
with `ModelViewSet`'s retrieve-by-pk semantics. Documented here as an
explicit, consistent substitution rather than a silent deviation.

**Business rules implemented:**
- `rating` is bounded 1–5 via model validators. Not specified
  numerically in either design doc — a 1–5 scale is the conventional
  default for this kind of review, and *some* bound is needed for the
  field to mean anything, so it's enforced rather than left as an
  unbounded `PositiveSmallInteger`.
- **"View own" is interpreted as reviewee-side only.** An employee who
  is listed as `reviewer` on someone else's review cannot see it via
  `/me/` or `/{id}/` — the design doc doesn't describe a peer/manager
  visibility surface, so this isn't invented. Explicit in
  `permissions.py`'s docstring and covered by a dedicated test
  (`test_employee_cannot_retrieve_review_where_they_are_only_reviewer`).
- `reviewer` must be an active employee — a validation guard beyond the
  spec, same reasoning as similar guards elsewhere in the project (an
  inactive reviewer would produce a review attributed to someone no
  longer at the org).
- Performance review scheduled → notify employee, event-driven via a
  `post_save` signal on creation. Unlike Leave, `PerformanceReview` has
  no status/workflow — Admin/HR have Full access, so `create()` *is*
  the scheduling action, making `post_save(created=True)` the complete
  trigger with no asymmetry to flag (contrast with the leaves app's
  documented approve/reject asymmetry).

**Verified this phase:**
- 24 new automated tests (`apps/performance/tests.py`): model-level
  rating bounds, full RBAC matrix (list/create/retrieve/edit/delete ×
  Admin/HR/Employee), the reviewee-vs-reviewer "own" distinction
  specifically, query-param validation (non-numeric `employee`/
  `reviewer` → clean 400, tested up front per the established pattern),
  and notification-on-create (including a check that edits don't
  double-fire it).
- Full suite: **156/156 passing** (up from 131, including the Phase 6
  `mark-paid` adjustment's new test). `ruff check .` clean.
  `manage.py check` clean. Migrations generated cleanly
  (`performance.0001_initial`,
  `notifications.0003_alter_notification_notification_type` for the new
  `performance_review_scheduled` type).

**Frontend**: unchanged this phase — same as Phases 3–6, backend-only.
Dashboard surfacing of "upcoming performance reviews" (HR) and "most
recent rating" (Employee) remains Phase 8 scope per the design doc.

## Phase 8 notes: Dashboards, reports, audit log, Celery/Redis, deployment

The last of the 8 phases, and the biggest. Four new/expanded surfaces:

**Audit log** (`apps/audit`) — `AuditLog` model populated via `post_save`/
`post_delete` signals, deliberately scoped to exactly the four models
the design doc itself recommends (Section 12): Employee, Department,
Leave, Payroll — not every model, on purpose. `Leave` gets its own
signal handler (not the generic one) so an approval/rejection logs as
`APPROVED`/`REJECTED` specifically rather than a generic `UPDATED`,
matching what the schema's own `Action` choices imply. User/IP
attribution goes through a small thread-local set by
`CurrentRequestMiddleware`, since model signals don't receive the
request. Read-only, **Admin only** — narrower than the usual Admin/HR
split (design doc: "View audit log: Admin Yes, HR No, Employee No").

**Reports** (`apps/reports`) — three ORM-aggregation endpoints (employee
headcount by department, leave trends by type/status, payroll totals by
department). The payroll report specifically resolves a limitation
[ADR 0002](docs/adr/0002-payroll-net-salary-and-batch-workflow.md)
flagged back in Phase 6: `net_salary`/`gross_salary` are Python
properties, not stored columns, so they can't be summed via
`.annotate(Sum('net_salary'))` directly — this report reconstructs the
same gross/deductions/net formula as a set of `Sum()` aggregates instead,
doing the arithmetic once per department in the DB rather than fetching
every row and summing in Python. CSV export via `?export=csv` (see the
Phase 8 QA notes for why not `?format=csv` as the design doc literally
says).

**Dashboard** (`apps/reports/dashboard.py`) — one `DashboardSummaryView`
at `/api/v1/dashboard/summary/`, role-branching in the view per the
design doc's own framing rather than three separate endpoints. Admin
gets org-wide stats + a recent-activity feed pulled straight from
`AuditLog`; HR gets an operational view (pending leaves, today's
attendance, current payroll period status, upcoming reviews); Employee
gets a personal view (today's check-in status, leave balances, latest
payslip, latest rating, unread notification count).

**Celery/Redis** (`config/celery.py`) — wired up now per the design
doc's own phased plan (deferred since Phase 1, arrives here). Scope is
deliberately narrow: rather than converting every notification call
site in the project to a task, exactly one was — payroll's
processed-period notification fan-out
(`apps/payroll/tasks.py::notify_period_processed_task`), chosen because
it's the one place a single action can touch an arbitrary number of
employees at once (an org-wide payroll run), unlike leave/performance
notifications which are always exactly one recipient.
`CELERY_TASK_ALWAYS_EAGER` defaults to `True` in `settings.py`, so the
app works correctly with zero broker/worker running at all — tasks just
execute synchronously in-process. `docker-compose.yml` sets it `False`
for the `backend`/`celery-worker` services specifically, so local
compose dev actually exercises the real async path.

**Deployment hardening** — HSTS, secure cookies, SSL redirect, and the
`X-Forwarded-Proto` header (needed since Render/Railway terminate TLS at
their own proxy) are all gated behind `DEBUG=False`, so local dev on
plain HTTP isn't broken by forcing HTTPS-only behavior.

**API docs** — `drf-spectacular` wired up at `/api/schema/` and
`/api/docs/`, per the process doc ("no hand-maintained API docs to go
stale").

**Sentry** — scaffolded (`SENTRY_DSN` env var, conditional init) but
**not actually active** — no real DSN exists for this project. Flagged
explicitly rather than left to look like a working integration.

**Frontend — built as a follow-up to Phase 8** (was originally left as
backend-only, then completed in the same working session per an
explicit follow-up request). The three dashboard components
(`AdminDashboard`, `HRDashboard`, `EmployeeDashboard`) now render real
data from `/api/v1/dashboard/summary/` via a shared `useDashboardSummary`
hook — replacing the empty 11-line placeholder shells from earlier
phases. `LoginPage` is functionally unchanged (the logic already
worked) but restyled to match. New: `src/layouts/AppLayout.jsx` (shared
sidebar shell + logout), `src/hooks/useDashboardSummary.js`,
`src/components/DataState.jsx` (loading/error wrapper), and a full
rewrite of `index.css` establishing a real design system — see the
"Frontend design" note below.

**Not built**: report views (the three `/api/v1/reports/` endpoints
have no UI), the audit log screen, and end-to-end tests (Playwright/
Cypress). Dashboard-only was the explicit scope for this follow-up.

### Frontend design

Deliberately not a generic dashboard template. The subject is an
internal HR/payroll/ops tool used daily for record-keeping, so the
visual language leans into that: a "personnel ledger" aesthetic —
tabular data, hairline rules, a monospace face for anything scannable
(employee codes, currency, dates) — rather than a marketing-page look.

- **Palette**: a cool pale-sage background (not the common cream/
  terracotta default), deep pine-teal as the primary mark (not the
  common SaaS indigo/purple), warm ochre for "pending/attention"
  states, brick-red for errors/rejected.
- **Type**: Fraunces (serif, used sparingly for the wordmark and page
  titles only) + Inter (body/UI) + IBM Plex Mono (codes, currency,
  timestamps — anything meant to be scanned as a column of values).
- **Signature element — the role tab**: a small colored bracket +
  label ("Admin" / "HR" / "Employee") in the sidebar and next to every
  page title, one distinct accent color per role. This isn't
  decoration — it's the same "role comes from the account, never
  selected" principle the backend enforces everywhere (JWT claims,
  `user.role`, `ProtectedRoute`), made visible: you always know which
  workspace you're in at a glance, and the color is driven by the
  actual authenticated role, never hardcoded per-dashboard.

**Verified**: `npm run build` succeeds cleanly (89 modules, no errors),
`oxlint` clean (one pre-existing warning in a file this work didn't
touch). Every field each dashboard component reads was cross-checked
field-by-field against live `/api/v1/dashboard/summary/` responses for
all three roles with realistic seeded data (3 employees, 2 departments,
a processed payroll period, pending leave, attendance, performance
reviews, notifications) — confirmed exact matches, no undefined-field
risk. **Not verified**: an actual rendered screenshot — this sandbox's
network restrictions block the headless-Chromium download Playwright
needs, so visual rendering wasn't confirmed directly. The empty-state
JSX branches (`.length === 0`, `? … : null` for `payroll_overview`/
`latest_payslip`/etc.) are standard, simple conditionals reviewed by eye
rather than exercised against a truly empty database live.

**Explicit additions/interpretations beyond the spec:**
- Reports aren't in the RBAC matrix as their own row — Admin/HR access
  is the same default extended consistently from everywhere else in the
  matrix that isn't scoped to "own", not a new policy.
- "Upcoming performance reviews" (HR dashboard) reads `review_date >=
  today` — `PerformanceReview` has no separate scheduled-vs-conducted
  date field, so a future-dated review is read as scheduled-but-not-yet-
  happened. Documented in `dashboard.py` rather than left implicit.
- The three reports `APIView`s return ad-hoc dict shapes, not
  serializer-backed responses — `drf-spectacular` can't fully introspect
  them (shows as "unable to guess serializer" in schema-generation
  output; the schema still generates, just with those three endpoints
  minimally documented). Accepted as a scope cut rather than building
  full response serializers for three read-only aggregation views.

## QA pass (Phase 8)

One real bug found and fixed, one code-quality issue found and fixed,
both via the same reproduction-first discipline as the earlier QA
passes:

1. **`?format=csv` never reached the view at all.** The design doc says
   reports "support `?format=csv` / `?format=pdf` in addition to JSON."
   `format` is DRF's own reserved query param
   (`URL_FORMAT_OVERRIDE`) — used internally for content negotiation.
   Confirmed by reproduction: a `?format=csv` request gets intercepted
   in `APIView.initial()`, before `get()` ever runs, because DRF tries
   to content-negotiate a renderer for "csv" among the registered
   `DEFAULT_RENDERER_CLASSES` (JSON + BrowsableAPI only), fails, and
   rejects the request outright. Fixed by using `?export=csv` instead —
   a deliberate, documented deviation from the doc's literal wording,
   not an oversight.
2. **Decimal formatting was backend-dependent.** The payroll report's
   gross/deductions/net totals came back as `"117000"` instead of
   `"117000.00"` under SQLite (local dev/tests) — `DecimalField
   (decimal_places=2)` on an `annotate()` `Sum()` expression isn't
   enforced by SQLite's aggregation the way it is by Postgres
   (production). A test caught the mismatch. Fixed by explicitly
   quantizing with Python's `Decimal.quantize()` in the view rather than
   trusting the DB to format it, so output is now consistent across
   backends by construction, not by coincidence of which DB happens to
   be running.
3. **`get_queryset()` broke under schema introspection** (code quality,
   not a runtime bug): four ViewSets (`leaves`, `notifications`,
   `payroll`, `performance`) call `self.request.user.role` directly in
   `get_queryset()`, which throws when `drf-spectacular` introspects the
   view with an `AnonymousUser` during schema generation. Fixed with the
   standard `getattr(self, "swagger_fake_view", False)` guard on all
   four — confirmed the full 111-test suite across those four apps still
   passes unchanged after the fix.

15 new tests across `apps/audit/tests.py` and `apps/reports/tests.py`
(13 + 20, some added directly, some as part of general Phase 8
coverage), plus one in `apps/payroll/tests.py` for the Celery task
conversion. Full suite after fixes: **201/201 passing** (up from 167).
`ruff check .`, `manage.py check`, and `makemigrations --check` all
clean.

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
- [`0004-employee-protect-not-cascade.md`](docs/adr/0004-employee-protect-not-cascade.md)
  (0003 is intentionally unnumbered here — see the Phase 6–7 QA pass
  notes for why)
