# API Reference

All application endpoints are versioned under `/api/v1/`.

- **Authentication**: `Authorization: Bearer <access_token>` (SimpleJWT; 15 min access, 7 day rotating/blacklisted refresh).
- **Pagination**: Page-number pagination (`?page=1`, `PAGE_SIZE = 20`) on list endpoints.
- **Rate Limits**: `20/min` anonymous, `1000/day` authenticated.
- **OpenAPI / Swagger**:
  - `GET /api/v1/schema/` — OpenAPI 3 schema (drf-spectacular)
  - `GET /api/v1/docs/` — Interactive Swagger UI
- **Health Check**:
  - `GET /health/` — Returns `{"status": "ok", "database": "ok"}` (`503` if PostgreSQL is unreachable).

---

## 1. Auth & Users (`/api/v1/auth/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `POST` | `/api/v1/auth/register/` | Public | Always creates an `employee` user; enforces `AUTH_PASSWORD_VALIDATORS` |
| `POST` | `/api/v1/auth/login/` | Public | Body: `{email, password}` → `{access, refresh}` (role embedded in JWT claims) |
| `POST` | `/api/v1/auth/refresh/` | Public | Rotates refresh token and blacklists the old one |
| `POST` | `/api/v1/auth/logout/` | Authenticated | Body: `{refresh}` → blacklists token (`204 No Content`) |
| `GET`, `PATCH` | `/api/v1/auth/me/` | Authenticated | `GET` returns current user profile; `PATCH` updates own `first_name` / `last_name` only (`role` and account flags are immutable) |
| `POST` | `/api/v1/auth/change-password/` | Authenticated | Body: `{current_password, new_password}` → updates password after validating `AUTH_PASSWORD_VALIDATORS` |
| `GET`, `POST` | `/api/v1/auth/users/` | Admin | Filters: `?role=`, `?is_active=`, `?search=` (`email`, `username`, `first_name`, `last_name`) |
| `GET`, `PATCH` | `/api/v1/auth/users/{id}/` | Admin | Blocks self-demotion or self-deactivation (`400`) |

---

## 2. Departments & Employees (`/api/v1/departments/`, `/api/v1/employees/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/departments/` | Admin, HR | Paginated department list |
| `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/departments/{id}/` | Admin | Full CRUD |
| `GET` | `/api/v1/employees/` | Admin, HR, Employee | Employee sees own record only. Filters: `?search=`, `?department=`, `?status=`, `?designation=` |
| `GET` | `/api/v1/employees/me/` | Authenticated | Own employee record without needing its ID |
| `POST`, `PUT`, `PATCH` | `/api/v1/employees/` | Admin, HR | Create / update employee |
| `DELETE` | `/api/v1/employees/{id}/` | Admin | HR receives `403` |

---

## 3. Attendance (`/api/v1/attendance/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/attendance/` | Admin, HR | Filters: `?employee=`, `?status=`, `?department=`, `?date_from=`, `?date_to=` |
| `GET` | `/api/v1/attendance/me/` | Authenticated | Employee's own attendance history (same filters) |
| `POST` | `/api/v1/attendance/check-in/` | Authenticated | Self-service check-in; `400` if already checked in today |
| `POST` | `/api/v1/attendance/check-out/` | Authenticated | Self-service check-out; `400` if not checked in or already checked out |
| `GET` | `/api/v1/attendance/report/monthly/` | Admin, HR | Query: `?month=&year=&department=&employee=`. ORM-aggregated counts & hours |
| `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/attendance/{id}/` | Admin | Manual correction outside self-service flow |

---

## 4. Leaves (`/api/v1/leaves/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/leaves/` | Admin, HR | List all leave requests |
| `GET` | `/api/v1/leaves/me/` | Authenticated | Employee's own leave history |
| `POST` | `/api/v1/leaves/` | Authenticated | Apply for leave; checks date validity & overlaps; triggers `leave_applied` notification |
| `PATCH` | `/api/v1/leaves/{id}/cancel/` | Owner | Cancels own `pending` leave (`pending` → `cancelled`) |
| `PATCH` | `/api/v1/leaves/{id}/approve/` | Admin, HR | Atomic lock + balance check + decrement (`pending` → `approved`); notifies employee |
| `PATCH` | `/api/v1/leaves/{id}/reject/` | Admin, HR | Rejects `pending` leave (`pending` → `rejected`); notifies employee |
| `GET` | `/api/v1/leaves/balance/` | Authenticated | Employee: own balances. Admin/HR: `?employee=<id>&year=<yyyy>` |
| `POST` | `/api/v1/leaves/allocate-balance/` | Admin, HR | Creates or updates annual `LeaveBalance` (`employee`, `leave_type`, `year`, `allocated_days >= used_days`) |
| `PUT`, `PATCH`, `DELETE` | `/api/v1/leaves/{id}/` | Admin | Manual override |

---

## 5. Payroll (`/api/v1/payroll/`)

### Payroll Periods
| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET`, `POST` | `/api/v1/payroll/periods/` | Admin, HR | List or create a `draft` period (`month`, `year`, `start_date`, `end_date`) |
| `GET` | `/api/v1/payroll/periods/{id}/` | Admin, HR | Retrieve period details |
| `PUT`, `PATCH`, `DELETE` | `/api/v1/payroll/periods/{id}/` | Admin | Allowed only while period is `draft` |
| `POST` | `/api/v1/payroll/periods/{id}/generate/` | Admin, HR | Idempotent batch creation for active employees (`draft`/`processing` → `processing`) |
| `POST` | `/api/v1/payroll/periods/{id}/process/` | Admin, HR | Locks rows (`processing` → `processed`); enqueues `notify_period_processed_task` |
| `POST` | `/api/v1/payroll/periods/{id}/mark-paid/` | Admin, HR | Terminal transition (`processed` → `paid`) |

### Payroll Rows & Payslips
| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/payroll/` | Admin, HR | Filters: `?employee=`, `?period=`, `?department=`, `?year=`, `?month=` |
| `GET` | `/api/v1/payroll/me/` | Authenticated | Employee's own payroll history |
| `GET` | `/api/v1/payroll/{id}/` | Admin, HR, Owner | Employee receives `404` for another employee's row |
| `GET` | `/api/v1/payroll/{id}/slip/` | Admin, HR, Owner | Streams an in-memory PDF payslip (`application/pdf`) |
| `POST`, `PUT`, `PATCH` | `/api/v1/payroll/{id}/` | Admin | Manual adjustments only while period is `draft` or `processing`; `net_salary` is read-only |

---

## 6. Performance Reviews (`/api/v1/performance/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/performance/` | Admin, HR, Employee | Filters: `?employee=`, `?department=`, `?reviewer=`, `?status=`, `?review_period=`, `?rating=`. Employee sees own `submitted`/`acknowledged` only |
| `GET` | `/api/v1/performance/me/` | Authenticated | Employee's own `submitted`/`acknowledged` reviews |
| `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/performance/{id}/` | Admin, HR | Full review management |
| `POST` | `/api/v1/performance/{id}/submit/` | Admin, HR | `draft` → `submitted`; notifies employee |
| `POST` | `/api/v1/performance/{id}/acknowledge/` | Owner | `submitted` → `acknowledged`; stamps `acknowledged_at` |
| `GET` | `/api/v1/performance/summary/` | Admin, HR | Query: `?department=&review_period=`. Total reviews, average rating, rating distribution |

---

## 7. Notifications (`/api/v1/notifications/`)

All endpoints are strictly scoped to `request.user`.

| Method | Endpoint | Notes |
|---|---|---|
| `GET` | `/api/v1/notifications/` | Own inbox; filter with `?is_read=true\|false` |
| `GET` | `/api/v1/notifications/unread-count/` | Unread notification count |
| `PATCH` | `/api/v1/notifications/{id}/mark-read/` | Mark single notification as read |
| `PATCH` | `/api/v1/notifications/mark-all-read/` | Mark all unread notifications as read |

---

## 8. Reports & Exports (`/api/v1/reports/`)

Use `?export=csv` for CSV downloads (never `?format=csv`).

| Method | Endpoint | Access | Filters |
|---|---|---|---|
| `GET` | `/api/v1/reports/dashboard-summary/` | Authenticated | Role-scoped KPIs (Admin/HR org-wide; Employee own record) |
| `GET` | `/api/v1/reports/employees/` | Admin, HR | `?department=`, `?status=`, `?export=csv` |
| `GET` | `/api/v1/reports/attendance/` | Admin, HR | `?month=`, `?year=`, `?department=`, `?export=csv` |
| `GET` | `/api/v1/reports/leaves/` | Admin, HR | `?year=`, `?status=`, `?leave_type=`, `?export=csv` |
| `GET` | `/api/v1/reports/payroll/` | Admin, HR | `?period=`, `?year=`, `?month=`, `?export=csv` |

---

## 9. Audit Log (`/api/v1/audit/`)

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/api/v1/audit/` | Admin | Read-only immutable audit log for `Employee`, `Department`, `Leave`, and `Payroll` |
| `GET` | `/api/v1/audit/{id}/` | Admin | Retrieve single audit entry with field-level `changes` JSON |
