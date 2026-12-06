# Role-Based Access Control (RBAC)

## Role Model

Every user has a single `role` on `accounts.User`:

- **`admin`** — Full organizational, user management, payroll, correction, and audit access.
- **`hr`** — Day-to-day workforce operations (employees, leave decisions, payroll batches, performance reviews, reports). Cannot delete employees/departments, manage user accounts, perform manual record overrides, or view audit logs.
- **`employee`** — Self-service access strictly scoped to their own linked `Employee` record (`user.employee`).

### Non-Negotiable Security Rules

1. **Single source of truth**: Role is always read from `request.user.role` via `apps/accounts/permissions.py`. Client-supplied role fields are ignored on public registration (always creates `employee`).
2. **No Django Groups mirroring**: Roles are enforced directly via DRF permission classes (`IsAdmin`, `IsAdminOrHR`, `IsAdminOrHRReadOnlyElse`, `IsOwnerOrAdminHR` subclasses) — see [ADR 0003](adr/0003-role-field-over-django-groups.md).
3. **Object-level isolation**: On every "own record only" resource (`employees`, `attendance`, `leaves`, `payroll`, `performance`, `notifications`), queryset scoping and object-level permission checks guarantee an Employee can never read or mutate another employee's data. Accessing another employee's record returns `404` (queryset-filtered) or `403`.
4. **Admin self-lockout guard**: On `PATCH /api/v1/auth/users/{id}/`, an Admin cannot demote their own `role` or set their own `is_active=False` (returns `400`).
5. **Backend enforces, frontend mirrors**: `ProtectedRoute` in `frontend/src/components/ProtectedRoute.jsx` gates UI routes for UX, but every API endpoint enforces authorization independently.

---

## Core Permission Matrix

Every **No** cell is expected to have an automated backend test asserting `403 Forbidden` (or `404` when object-scoped).

| Feature / Resource | Admin | HR | Employee |
|---|---|---|---|
| **User accounts (`/api/v1/auth/users/`)** | List, retrieve, create, update | No | No |
| **Create / update employees** | Yes | Yes | No |
| **Delete employees** | Yes | No | No |
| **View employees** | All | All | Own record only |
| **Create / update departments** | Yes | View only | No |
| **Delete departments** | Yes | No | No |
| **Attendance self-service (check-in / check-out / `/me/`)** | Own (if linked) | Own (if linked) | Own |
| **Attendance list & monthly report** | All | All | No (use `/me/`) |
| **Attendance manual create / edit / delete** | Yes | No | No |
| **Leave apply & cancel (own pending)** | Own (if linked) | Own (if linked) | Own |
| **Leave list, approve, reject** | Yes | Yes | No (use `/me/`) |
| **Leave balance** | Any (`?employee=`) | Any (`?employee=`) | Own only |
| **Leave manual edit / delete** | Yes | No | No |
| **Payroll periods (create / generate / process / mark-paid)** | Yes | Yes | No |
| **Payroll periods (edit dates / delete draft)** | Yes (draft only) | No | No |
| **View payroll & PDF payslip** | All | All | Own only |
| **Payroll manual create / edit** | Yes (draft/processing only) | No | No |
| **Performance reviews (CRUD & submit)** | Full | Full | No |
| **Performance reviews (view & acknowledge)** | All | All | Own `submitted` / `acknowledged` only |
| **Performance summary analytics** | Yes | Yes | No |
| **Notifications inbox** | Own inbox | Own inbox | Own inbox |
| **Dashboard summary (`/reports/dashboard-summary/`)** | Org-wide KPIs | Org-wide KPIs | Own KPIs only |
| **Reports & CSV exports (`/reports/{module}/`)** | Yes | Yes | No |
| **Audit log (`/api/v1/audit/`)** | Read-only | No | No |

---

## Frontend Route Gating (`frontend/src/App.jsx`)

| Route | Allowed Roles |
|---|---|
| `/login`, `/unauthorized` | Public |
| `/admin` | `admin` |
| `/hr` | `hr` |
| `/employee` | `employee` |
| `/users`, `/audit` | `admin` |
| `/departments` | `admin`, `hr` |
| `/employees`, `/attendance`, `/leaves`, `/payroll`, `/performance`, `/notifications` | `admin`, `hr`, `employee` (UI adapts to role) |

---

## Shared Permission Classes (`apps/accounts/permissions.py`)

- `IsAdmin` — Requires `request.user.is_authenticated` and `request.user.role == "admin"`.
- `IsAdminOrHR` — Requires `request.user.role in ("admin", "hr")`.
- `IsAdminOrHRReadOnlyElse` — Safe methods (`GET`, `HEAD`, `OPTIONS`) for authenticated users; write methods restricted to `admin`.
- `IsOwnerOrAdminHR` — Abstract object-level permission; allows `admin`/`hr`, otherwise delegates to `get_owner_user(obj) == request.user`. Domain apps subclass this to resolve ownership cleanly.
