# Changelog

All notable changes to the Employee Management System are tracked here by delivery phase.

## Phase 20 — Enterprise SaaS UI/UX Overhaul (Light Indigo Shell, `⌘K`, Bento Analytics, 5-Tab Dossier, Leave Gantt, PDF Previewer & Forensic Diff)
- **Phase 20A (Backend Addons & Shell):** Added Admin/HR executive dashboard addons (`department_headcount`, `who_is_out_today`, `pending_approvals`), Leave `?start_date=&end_date=` overlap filter, Payroll `is_flagged`/`flag_reason` + `?inline=1` PDF disposition, Forensic Audit `actor_role`/`previous_state`/`new_state`/`changed_fields`, modular `.agents/rules/ui-ux-overhaul.md`, `recharts`/`cmdk`/`clsx`/`tailwind-merge`, Light White Sidebar + Indigo accent, and role-scoped `⌘K` `CommandPalette`.
- **Phase 20B (Bento Dashboard & Dossier):** Upgraded `OrgSummaryCards` with Recharts sparklines, built `ExecutiveBentoGrid` (Recharts Department Headcount donut, live Pending Leave Approvals with `ConfirmDialog`, Who Is Out Today strip), compact `ReportExportCard`, and upgraded `EmployeesPage` into the Personnel Ledger with Table/Grid toggle, Department/Status filter chips, and 5-tab `EmployeeDossierDrawer`.
- **Phase 20C (Leave Gantt & Payroll Preview):** Added circular `ProgressRing` leave balance cards, live Check-In timer pill on `AttendancePage`, 14-day `TeamAvailabilityGantt` with amber department overlap alerts, 3-step `PayrollPage` batch stepper, `All`/`Flagged` anomaly filter pills, and split-screen `PayslipPreviewPane` streaming ReportLab PDFs via `usePdfBlob`.
- **Phase 20D (Forensic Diff, Cycle Tracker & Code-Splitting):** Upgraded `AuditLogPage` with semantic action filter pills and side-by-side rose/emerald JSON diff viewer, added the `Performance Review Cycle Tracker` (`Draft → Submitted → Acknowledged`), and converted `App.jsx` routes to `React.lazy()` + `<Suspense>` code-splitting.

## Phase 19 — Free-Tier Live Deployment Prep (Vercel + Render + Neon)
- Added `frontend/vercel.json` with SPA `/(.*) -> /index.html` rewrite and security/caching headers matching `frontend/nginx.conf`.
- Added `render.yaml` Blueprint for a free-tier Docker web service (`ems-backend`, `/health/` probe, automatic `migrate` + idempotent `seed_ems_data --force`, Gunicorn on `$PORT`, and `sync: false` secret placeholders).
- Added opt-in recruiter demo quick-fill on `LoginPage.jsx` strictly gated behind `VITE_DEMO_MODE === "true"` (documented as `VITE_DEMO_MODE=false` in `frontend/.env.example`), with unit tests in `LoginPage.test.jsx`.
- Added Free-Tier Live Deployment (Vercel + Render + Neon) guide to `docs/deployment.md` and synced `README.md` Build Status.

## Phase 18 — Modern Responsive SaaS UI Overhaul
- **18A (SaaS Design System & Shell):** Configured Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` icons; added reusable `components/ui/` primitives (`Avatar`, `SlideOverDrawer`, `ConfirmDialog`, `ToastProvider`/`useToast`, `Skeleton`); redesigned `DashboardLayout` (sticky dark-zinc sidebar + mobile slide-over drawer), split-screen `LoginPage`, `ChangePasswordModal`, `DataState`, `ErrorBoundary`, and `UnauthorizedPage`.
- **18B (Dashboards & Directory Overhaul):** Migrated `OrgSummaryCards`, `ReportExportCard`, `AdminDashboard`, `HRDashboard`, and `EmployeeDashboard` with visual progress bars and responsive table-to-card layouts; moved `EmployeesPage`, `DepartmentsPage`, and `UsersPage` creation/edit forms into `SlideOverDrawer` and protected Admin deletes with `ConfirmDialog`.
- **18C (Operations Pages & Legacy CSS Cleanup):** Migrated `LeavesPage`, `PayrollPage`, `PerformancePage`, `AttendancePage`, `NotificationsPage`, `AuditLogPage`, and `ProfilePage` to Tailwind + `lucide-react` with `SlideOverDrawer` forms, `ConfirmDialog` delete gates on `PayrollPage` and `PerformancePage`, visual leave-balance progress cards, and single-DOM responsive table-to-card views; stripped unused legacy CSS from `frontend/src/index.css` and synced docs/tests.

## Phase 17 — CI & Docker Polish
- Upgraded GitHub Actions in `.github/workflows/ci.yml` to Node 24-native major versions (`actions/checkout@v7`, `actions/setup-python@v7`, `actions/setup-node@v7`) to eliminate Node 20 deprecation warnings.
- Converted `backend/Dockerfile` to a 2-stage build (`builder` installs `gcc`/`libpq-dev` into `/opt/venv`; `runtime` uses `python:3.12-slim` with only `libpq5`, non-root `appuser`, and `collectstatic`).
- Synced `README.md` Build Status and prepared `v1.0.0` release.

## Phase 16 — Production Hardening & Zero-Warning Release
- Added distributed `RedisCache` configuration in `settings.py` (when `REDIS_CACHE_URL` is set or `CELERY_TASK_ALWAYS_EAGER=False`) with `LocMemCache` fallback for local dev/test.
- Enforced strict production `SECRET_KEY` validation (`ImproperlyConfigured` if missing, dev fallback, or `< 32` chars when `DEBUG=False`), `JSONRenderer`-only DRF responses, authenticated-only OpenAPI schema/docs, and env-driven `CSRF_TRUSTED_ORIGINS`.
- Upgraded `/health/` to execute a live `SELECT 1` database query to detect stale pooled connections.
- Eliminated all `drf_spectacular` warnings (`manage.py check --deploy` → 0 issues) via `AuditAwareJWTAuthenticationScheme`, serializer return annotations, and `@extend_schema` on report `APIView`s.
- Hardened `frontend/nginx.conf` (gzip, security headers preserved across location blocks, `no-cache` on `index.html`) and `docker-compose.prod.yml` (backend `/health/` check, `service_healthy` dependency, Gunicorn timeout & stdout/stderr logging).
- Added production hardening & OpenAPI tests in `backend/config/tests.py` and synced `.env.example`, `docs/deployment.md`, `README.md`, and `CHANGELOG.md`.

## Phase 15 — Core Workflow, Dashboard & Auth Interceptor Tests
- Added Vitest + React Testing Library coverage for core workflow pages: `EmployeesPage`, `AttendancePage`, `LeavesPage`, `PayrollPage`, and `PerformancePage`.
- Added Vitest coverage for remaining workspace pages: `DepartmentsPage`, `UsersPage`, `NotificationsPage`, and `LoginPage`.
- Added Vitest coverage for `ReportExportCard` (`?export=csv` verification and error surfacing), role dashboards (`AdminDashboard`, `HRDashboard`, `EmployeeDashboard`), and `api.js` (JWT Bearer attachment, single-flight 401 refresh + concurrent request queueing, failed-refresh cleanup, and auth endpoint bypass).
- Synced `README.md` Build Status table with Phase 15.

## Phase 14 — Self-Service Profile & Release Docs Sync
- Added `PATCH /api/v1/auth/me/` with `UserProfileUpdateSerializer` allowing authenticated users to update only `first_name` and `last_name` (ignoring/blocking `role`, `email`, and account flag mutations).
- Added `/profile` (`ProfilePage`) with read-only account summary, editable name form synced live to `AuthContext`, and quick access to `ChangePasswordModal`.
- Added `Profile` navigation link and display name rendering in `DashboardLayout`, plus Vitest coverage (`ProfilePage.test.jsx`).
- Synced `README.md` Build Status (Phases 9–14), `docs/api.md`, and introduced `CHANGELOG.md`.

## Phase 13 — Backend Security & Observability
- Added env-configurable DRF `ScopedRateThrottle` limits on auth endpoints (`login`, `register`, `refresh`, `change-password`).
- Enhanced `/health/` to probe Redis connectivity when `CELERY_TASK_ALWAYS_EAGER=False` (or report `"redis": "skipped"` in eager mode).
- Added `RequestIDLoggingMiddleware` (`X-Request-ID` propagation), `RequestIDFilter`, and `JsonLogFormatter` (`LOG_FORMAT=json|text`).

## Phase 12 — Resilience, Critical-Path UI Tests & Query Indexes
- Added React `ErrorBoundary` wrapping the application shell (`App.jsx`) with unit tests.
- Added critical-path Vitest coverage for `DashboardLayout` RBAC navigation and `AuditLogPage`.
- Added composite database indexes across `Attendance`, `Leave`, `Notification`, `PayrollPeriod`, and `PerformanceReview` models.

## Phase 11 — Frontend Test Suite & CI Gate
- Added Vitest + React Testing Library test suite and wired `npm test` into `.github/workflows/ci.yml`.
- Aligned CI/Docker runtimes and row-level locking tests.

## Phase 10 — Production Readiness & Self-Service Password Change
- Added `POST /api/v1/auth/change-password/` API and `ChangePasswordModal` UI.
- Added idempotent `seed_ems_data` management command (guarded against running in production without `--force`).
- Added production Dockerfiles (Gunicorn + WhiteNoise backend, Nginx SPA frontend) and `docker-compose.prod.yml`.

## Phase 9 — Admin Audit Explorer & Workspace Completion
- Added Admin-only `/audit` (`AuditLogPage`) with filtering and pagination.
- Hardened production settings (`SECURE_HSTS_*`, `SECURE_SSL_REDIRECT`, secure cookies) and CI pipeline.

## Phase 8 — Dashboards, Reports, AuditLog, Celery & OpenAPI
- Built Admin, HR, and Employee dashboards with KPI summary endpoints and `?export=csv` exports.
- Added scoped `AuditLog` tracking (`Employee`, `Department`, `Leave`, `Payroll`) with actor middleware.
- Integrated Redis + Celery async notification tasks and `drf-spectacular` OpenAPI/Swagger UI (`/api/v1/docs/`).

## Phase 7 — Performance Reviews
- Implemented `PerformanceReview` workflow (`draft` → `submitted` → `acknowledged`), summary analytics, notifications, and RBAC tests.

## Phase 6 — Payroll Batch Processing & PDF Payslips
- Implemented `PayrollPeriod` (`draft` → `processing` → `processed` → `paid`), computed `net_salary`, and ReportLab in-memory PDF payslips.

## Phase 5 — Leave Management & Atomic Balances
- Implemented `Leave` workflow with atomic `select_for_update()` balance accounting on `LeaveBalance` and approval notifications.

## Phase 4 — Attendance Tracking
- Implemented self-service check-in/check-out, working hours & overtime calculation, and monthly ORM-aggregated reports.

## Phase 3 — Employee & Department Management
- Implemented `Department` and `Employee` CRUD with search, filtering, pagination, and object-level isolation.

## Phases 1–2 — Core Platform, Auth & RBAC
- Bootstrapped Django + DRF + PostgreSQL, React (Vite), Docker Compose, GitHub Actions CI, custom `User` model, SimpleJWT with token rotation/blacklisting, and role-based permissions (`Admin`, `HR`, `Employee`).
