# System Architecture

## Overview

The **Employee Management System (EMS)** is a single-tenant, role-based HR and workforce operations platform built with **Django + Django REST Framework** (backend), **PostgreSQL** (primary datastore), **Redis + Celery** (background task queue), and **React (Vite)** (frontend).

Three roles — **Admin**, **HR**, and **Employee** — share one backend API and one frontend application. Role identity is always derived from `request.user.role` (and embedded in JWT claims at login); clients can never select or spoof a role.

> **Single-tenant by design.** There are no organization/tenant foreign keys, tenant managers, billing, or plan models in this codebase.

---

## High-Level Architecture

```mermaid
flowchart LR
    Browser["React SPA (Vite :5173)"] -->|HTTPS / JWT Bearer| API["Django + DRF (:8000 /api/v1/)"]
    API --> PG["PostgreSQL 16"]
    API -->|Enqueue tasks| Redis["Redis 7 Broker"]
    Redis --> Celery["Celery Worker"]
    Celery --> PG
```

### Runtime Services (`docker-compose.yml`)

| Service | Image / Build | Port | Purpose |
|---|---|---|---|
| `db` | `postgres:16-alpine` | `5432` | Primary relational database (`ems_db`) |
| `redis` | `redis:7-alpine` | `6379` | Celery message broker & result backend |
| `backend` | `./backend` | `8000` | Django + DRF API, Swagger UI, `/health/` |
| `celery` | `./backend` | — | Async task worker (`celery -A config worker -l info`) |
| `frontend` | `./frontend` | `5173` | React (Vite) single-page application |

---

## Backend Module Layout (`backend/apps/`)

Business logic lives on models and `services.py` modules; views stay thin (`ViewSet` + serializers + explicit DRF permissions).

| App | Responsibility | Key Models / Components |
|---|---|---|
| `accounts` | Custom `User` (email login), JWT auth, token rotation/blacklisting, Admin user management, shared RBAC permission classes | `User`, `AuditAwareJWTAuthentication`, `permissions.py` |
| `employees` | Organization structure and employee directory | `Department`, `Employee` |
| `attendance` | Self-service check-in/out, working hours & overtime derivation, monthly ORM-aggregated reports | `Attendance` |
| `leaves` | Leave applications, overlap checks, atomic balance deduction on approval, approval/rejection workflow | `Leave`, `LeaveBalance`, `signals.py` |
| `payroll` | Batched monthly payroll runs, computed earnings/deductions/net salary, in-memory PDF payslips (ReportLab), async employee notifications | `PayrollPeriod`, `Payroll`, `payslip.py`, `tasks.py` |
| `performance` | Periodic performance reviews (`draft` → `submitted` → `acknowledged`) and department/period summary analytics | `PerformanceReview`, `services.py` |
| `notifications` | Per-user scoped notification inbox (`leave_*`, `payroll_processed`, `performance_review`) | `Notification` |
| `reports` | Role-scoped dashboard KPIs and JSON / CSV (`?export=csv`) organizational exports | `services.py`, report `APIView`s |
| `audit` | Immutable change log for `Employee`, `Department`, `Leave`, and `Payroll` via model signals + actor middleware | `AuditLog`, `middleware.py`, `signals.py`, `services.py` |

---

## Frontend Module Layout (`frontend/src/`)

| Directory / File | Responsibility |
|---|---|
| `services/api.js`, `services/authService.js` | Single shared Axios client with JWT bearer attachment and automatic 401 refresh interceptor |
| `context/AuthContext.jsx`, `hooks/useAuth.js` | Session state, role resolution from JWT/profile, login/logout lifecycle |
| `hooks/useDashboardSummary.js` | Data-fetching hook for `/api/v1/reports/dashboard-summary/` |
| `components/ProtectedRoute.jsx` | Role-gated React Router wrapper (mirrors backend RBAC; backend remains source of truth) |
| `components/DataState.jsx` | Shared loading / empty / error UI wrapper |
| `layouts/DashboardLayout.jsx` | Shared navigation shell and role-aware sidebar |
| `dashboards/` | `AdminDashboard`, `HRDashboard`, `EmployeeDashboard` |
| `pages/` | `LoginPage`, `UnauthorizedPage`, `EmployeesPage`, `DepartmentsPage`, `AttendancePage`, `LeavesPage`, `PayrollPage`, `PerformancePage`, `NotificationsPage`, `UsersPage` |
| `index.css` | Design tokens (`Fraunces` / `Inter` / `IBM Plex Mono`; pine-teal, amber, and slate role accents) |

---

## Core Architectural Patterns & Invariants

### 1. Authentication & Audit Actor Binding
- Authentication uses **SimpleJWT** (`ACCESS_TOKEN_LIFETIME = 15m`, `REFRESH_TOKEN_LIFETIME = 7d`, `ROTATE_REFRESH_TOKENS = True`, `BLACKLIST_AFTER_ROTATION = True`).
- `AuditAwareJWTAuthentication` (`apps/accounts/authentication.py`) extends `JWTAuthentication` to bind the authenticated `User` into the audit actor context on every API request, paired with `AuditActorMiddleware` (`apps/audit/middleware.py`).
- DRF throttling is enabled globally (`anon: 20/min`, `user: 1000/day`) and pagination defaults to `PageNumberPagination` (`PAGE_SIZE = 20`).

### 2. Computed Financial & Balance Values
- **`Payroll.gross_salary`**, **`Payroll.total_deductions`**, and **`Payroll.net_salary`** are Python `@property` calculations — never stored columns and never accepted as client input (see [ADR 0002](adr/0002-payroll-net-salary-and-batch-workflow.md)).
- **`LeaveBalance.remaining_days`** (`allocated_days - used_days`) is likewise a `@property`, never stored.

### 3. Concurrency & Transactional Integrity
- **Leave approval/rejection** runs inside `transaction.atomic()` with `select_for_update()` on both `Leave` and `LeaveBalance`, re-checking status and balance after acquiring locks so concurrent requests cannot overdraw a balance.
- **Payroll period transitions** (`generate`, `process`, `mark-paid`) acquire a `select_for_update()` row lock on `PayrollPeriod` inside `transaction.atomic()`.

### 4. Event-Driven Notifications & Background Tasks
- `LEAVE_APPLIED` notifications are triggered via a Django `post_save` signal (`apps/leaves/signals.py`).
- `LEAVE_APPROVED`, `LEAVE_REJECTED`, and `PERFORMANCE_REVIEW` notifications are created explicitly during their state-transition actions.
- `PAYROLL_PROCESSED` notifications are dispatched via Celery task `apps.payroll.tasks.notify_period_processed_task`. In local dev and test environments, `CELERY_TASK_ALWAYS_EAGER=True` executes tasks synchronously by default; Docker Compose sets `CELERY_TASK_ALWAYS_EAGER=False` to exercise the Redis + Celery worker path.

### 5. Scoped Audit Trail
- Signal handlers in `apps/audit/signals.py` (`pre_save`, `post_save`, `post_delete`) automatically capture field-level diffs (`{"field": {"old": ..., "new": ...}}`) strictly for **four models**: `Employee`, `Department`, `Leave`, and `Payroll`.
- `AuditLog` is read-only via the API (`/api/v1/audit/`) and restricted to `Admin` only.

### 6. CSV & PDF Exports
- Report CSV exports use `?export=csv` (never `?format=csv`, which collides with DRF's `URL_FORMAT_OVERRIDE`).
- `CORS_EXPOSE_HEADERS = ["Content-Disposition"]` ensures the frontend can read exported filenames.
- PDF payslips (`GET /api/v1/payroll/{id}/slip/`) are generated in-memory with **ReportLab** (`apps/payroll/payslip.py`) and streamed directly with no temporary files on disk.

---

## Related Documents

- [Data Model & Workflows](data-model.md)
- [RBAC & Permissions](rbac.md)
- [API Reference](api.md)
- [Development & Operations](development.md)
- [Production Deployment](deployment.md)
- [Architecture Decision Records](adr/)
