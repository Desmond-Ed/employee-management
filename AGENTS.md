# AGENTS.md: Employee Management System

Single-tenant EMS. Backend: Django + DRF + PostgreSQL (+ Redis/Celery). Frontend: React (Vite).
Design docs live in `docs/`; decisions in `docs/adr/`. Read the relevant doc/ADR before changing a module.

## Hard rules (never violate)

1. **Net salary is computed, never an input.**
   `gross = basic + housing + transport + medical + bonus + overtime_pay`;
   `deductions = tax + pension + other_deductions`; `net = gross - deductions`.
2. **Leave balances live in `LeaveBalance`**, decremented on *approval* (not on application), inside `transaction.atomic()` with `select_for_update()`. Never recompute from leave history.
3. **Payroll runs are batched through `PayrollPeriod`** (draft → processing → processed → paid). No per-employee ad-hoc generation.
4. **Object-level permissions on every "own record only" endpoint.** Employees must never see another employee's attendance, leave, payroll, or reviews. If a new endpoint could leak cross-employee data, stop and flag it.
5. **Role comes from `request.user.role`** via `accounts/permissions.py`. Never accept a role from client input. There is no Django Groups/signal mirroring; don't add one.
6. **Single-tenant only.** Do not add organization/tenant fields, tenant managers, billing, or plan logic.
7. No secrets in commits. No edits to existing migrations; add new ones.

## RBAC matrix (every "No" needs a test asserting 403)

| Feature | Admin | HR | Employee |
|---|---|---|---|
| Create/update employees | Yes | Yes | No |
| Delete employees | Yes | No | No |
| Create/update departments | Yes | View only | No |
| Delete departments | Yes | No | No |
| Manage users/settings | Yes | No | No |
| Approve/reject leave | Yes | Yes | No |
| Generate payroll | Yes | Yes | No |
| View payroll | All | All | Own only |
| Performance reviews | Full | Full | View own |
| View audit log | Yes | No | No |

## Backend conventions

- App layout: `accounts, employees, attendance, leaves, payroll, performance, notifications, reports, audit`. Don't create new apps without asking.
- Business logic lives on models/services, not views. Views stay thin (ViewSets + serializers).
- API prefix `/api/v1/`. Document with drf-spectacular decorators.
- CSV export uses `?export=csv` (NOT `?format=csv`, which collides with DRF `URL_FORMAT_OVERRIDE`).
- Audit scope: Employee, Department, Leave, Payroll only.
- Celery runs with `CELERY_TASK_ALWAYS_EAGER=True` by default in dev/test.
- Tests: pytest-django + `APITestCase`. Prioritize permission boundaries and money/leave arithmetic. Run `pytest` and `ruff check .` before declaring done.

## Frontend conventions

- Axios instance with JWT attach + refresh-on-401 interceptor in `services/`. Don't create a second client.
- Data loading uses hooks (e.g. `useDashboardSummary`) and `components/DataState.jsx` for loading/empty/error states.
- Styling: Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` icons + `recharts`, `cmdk`, `clsx`, `tailwind-merge`, with Light White Sidebar (`bg-white border-slate-200`), `bg-slate-50` canvas, Indigo / Amber / Slate role accents, Inter / IBM Plex Mono (`tabular-nums`) typography, and shared UI primitives in `components/ui/` (`Avatar`, `SlideOverDrawer`, `ConfirmDialog`, `ToastProvider`, `Skeleton`, `ProgressRing`, `CommandPalette`). No other UI libraries without asking.
- Role-gated routes/UI must mirror backend permissions, but the backend is the source of truth.
- Run `npm run build` and `npx oxlint` before declaring done.

## How to work (quota-aware)

- **Plan first.** Produce a short implementation plan and wait for approval before editing code.
- **Small slices.** One endpoint or one screen per task. Keep diffs small; don't refactor unrelated code.
- **Don't re-read files** you've already read this task. Don't loop: after 3 failed attempts at the same fix, stop and report what you tried.
- **Tests with the code.** For permissions or money/leave logic, write the tests first.
- Work on a `feature/<short-name>` branch; never commit to `main` or `develop` directly.
- Finish with a walkthrough: what changed, what was tested, anything uncertain.
- When something is ambiguous (which phase, which role may do X), ask instead of assuming.
