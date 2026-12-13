# Employee Management System

[![CI](https://github.com/Desmond-Ed/employee-management/actions/workflows/ci.yml/badge.svg)](https://github.com/Desmond-Ed/employee-management/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?logo=vercel&logoColor=white)](https://employee-management-woad-seven.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A single-tenant, role-based Employee Management Platform built with **Django + Django REST Framework**, **PostgreSQL**, **Redis + Celery**, and **React (Vite)**.

Three roles (**Admin**, **HR**, **Employee**) share one codebase. Role is always read from the authenticated user's account (`request.user.role`), never selected by the client.

## Live Production Demo

- **Web App (Vercel):** [https://employee-management-woad-seven.vercel.app](https://employee-management-woad-seven.vercel.app)
- **REST API (Render Free):** `https://ems-backend-0206.onrender.com/api/v1/` *(note: Render free tier may take ~20–30s on first cold wake-up)*
- Use the on-screen **Demo Quick-Fill** switcher on the login page to explore **Admin**, **HR**, and **Employee** views (dashboards, `⌘K` command palette, employee dossier, leave workflows, payroll PDF payslips, CSV exports, and forensic audit logs).

## Stack

- **Backend**: Django + Django REST Framework, PostgreSQL 16, SimpleJWT (rotating + blacklisted refresh tokens), drf-spectacular (OpenAPI 3 / Swagger UI), ReportLab (in-memory PDF payslips)
- **Async Jobs**: Redis 7 + Celery (`CELERY_TASK_ALWAYS_EAGER=True` by default in local dev/test; worker service in Docker Compose)
- **Frontend**: React (Vite), Axios (JWT attach + refresh-on-401), React Router
- **CI**: GitHub Actions (`.github/workflows/ci.yml`) — `ruff`, `manage.py check`, `pytest` against Postgres, `oxlint`, and `vite build`

## Documentation

| Document | Contents |
|---|---|
| [System Architecture](docs/architecture.md) | Runtime topology, backend/frontend module layout, auth & audit design, core invariants |
| [Data Model & Workflows](docs/data-model.md) | ER diagram, model fields, computed properties (`net_salary`, `remaining_days`), state machines |
| [RBAC & Permissions](docs/rbac.md) | Role model, full Admin / HR / Employee access matrix, object-level isolation, frontend routes |
| [API Reference](docs/api.md) | Complete `/api/v1/` endpoint reference, filters, `?export=csv`, PDF payslips, Swagger |
| [Development & Operations](docs/development.md) | Docker & bare-metal setup, environment variables, testing, linting, production settings |
| [Production Deployment](docs/deployment.md) | Target topology, production env vars, security hardening, release checklist |
| [Agent Guidelines](AGENTS.md) | Engineering hard rules, RBAC invariants, and coding conventions |

### Architecture Decision Records (`docs/adr/`)
- [ADR 0001: Django + DRF over Node/Express](docs/adr/0001-django-over-node.md)
- [ADR 0002: Computed Net Salary & PayrollPeriod Batch Workflow](docs/adr/0002-payroll-net-salary-and-batch-workflow.md)
- [ADR 0003: `User.role` Field Over Django Groups Mirroring](docs/adr/0003-role-field-over-django-groups.md)

## Quickstart

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up --build
```

- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:8000/api/v1/ (health check at `/health/`)
- **Swagger UI**: http://localhost:8000/api/v1/docs/
- **Postgres**: `localhost:5432` (`ems_user` / `ems_password` / `ems_db` — dev only)
- **Redis**: `localhost:6379`

See [docs/development.md](docs/development.md) for bare-metal setup and environment variables.

## Project Structure

```text
employee-management/
├── backend/
│   ├── config/              # settings, root urls, celery, wsgi/asgi
│   └── apps/
│       ├── accounts/        # custom User, JWT auth, user management, RBAC permissions
│       ├── employees/       # Department, Employee
│       ├── attendance/      # check-in/out, working hours, monthly reports
│       ├── leaves/          # Leave, LeaveBalance, atomic approval, signals
│       ├── payroll/         # PayrollPeriod, Payroll, PDF payslips, Celery tasks
│       ├── performance/     # PerformanceReview workflow & summary analytics
│       ├── notifications/   # per-user notification inbox
│       ├── reports/         # dashboard KPIs & JSON/CSV (?export=csv) exports
│       └── audit/           # AuditLog, actor middleware, scoped model signals
├── frontend/
│   └── src/
│       ├── components/      # ProtectedRoute, ErrorBoundary, ChangePasswordModal, DataState, OrgSummaryCards, ReportExportCard, ui/ (Avatar, SlideOverDrawer, ConfirmDialog, ToastProvider, Skeleton)
│       ├── context/         # AuthContext
│       ├── dashboards/      # AdminDashboard, HRDashboard, EmployeeDashboard
│       ├── hooks/           # useAuth, useDashboardSummary
│       ├── layouts/         # DashboardLayout
│       ├── pages/           # Login, Employees, Departments, Attendance, Leaves, Payroll, Performance, Notifications, Profile, Users, AuditLog
│       └── services/        # api.js (axios + JWT refresh), authService.js
├── docs/                    # Architecture, data model, RBAC, API, development, deployment & ADRs
├── CHANGELOG.md
├── docker-compose.yml
├── docker-compose.prod.yml
└── .github/workflows/ci.yml
```

## Build Status

| Phase | Scope | Status |
|---|---|---|
| 1–2 | Django, DRF, Postgres, React, Docker, CI, custom User, JWT, RBAC | Done |
| 3 | Employee & Department CRUD, search, filtering, pagination | Done |
| 4 | Attendance check-in/out, overtime calculation, monthly reports | Done |
| 5 | Leave workflow, atomic `LeaveBalance` accounting, notifications | Done |
| 6 | Payroll batches (`PayrollPeriod`), computed `net_salary`, PDF payslips | Done |
| 7 | Performance reviews (`draft` → `submitted` → `acknowledged`) & summaries | Done |
| 8 | Role dashboards, reports/CSV exports, AuditLog, Redis/Celery, OpenAPI | Done |
| 9 | Admin Audit Log explorer page & production/CI security hardening | Done |
| 10 | Self-service password change API/UI, `seed_ems_data` command, production Docker packaging | Done |
| 11 | Vitest frontend test suite, CI test gate, and documentation sync | Done |
| 12 | React `ErrorBoundary`, critical-path UI tests, and database query indexes | Done |
| 13 | Scoped auth throttling, Redis `/health/` probe, `X-Request-ID` & structured JSON logging | Done |
| 14 | Self-service profile update (`PATCH /auth/me/`), `/profile` page, README & `CHANGELOG.md` sync | Done |
| 15 | Full frontend workflow, role dashboard, CSV export, and Axios JWT refresh interceptor tests | Done |
| 16 | Production hardening (Redis cache, `SECRET_KEY` guard, live `/health/` probe, zero OpenAPI warnings, Nginx/Compose hardening) | Done |
| 17 | CI Node 24 actions upgrade (`@v7`) and multi-stage slim backend `Dockerfile` | Done |
| 18 | Modern responsive SaaS UI overhaul (Tailwind CSS v4, `lucide-react`, `SlideOverDrawer`, `ConfirmDialog`, `ToastProvider`, mobile nav & card tables) | Done |
| 19 | Free-tier live deployment prep (`vercel.json`, `render.yaml`, opt-in `VITE_DEMO_MODE` quick-fill, and deployment guide) | Done |
| 20 | Enterprise SaaS UI/UX overhaul (Light Indigo shell, `⌘K` Command Palette, Recharts Bento dashboard, 5-tab Employee Dossier, Leave Gantt + ProgressRings, Payroll 3-step stepper + PDF previewer, Forensic Audit Diff, Performance Cycle Tracker & lazy route code-splitting) | Done |

## Verification

```bash
# Backend
cd backend && ruff check . && pytest

# Frontend
cd frontend && npx oxlint && npm test && npm run build
```
