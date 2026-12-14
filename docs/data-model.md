# Data Model & Domain Workflows

This document describes the relational schema, derived properties, constraints, and state machines across all backend apps.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o| Employee : "optional 1:1 link"
    Department ||--o{ Employee : "has members"
    Employee ||--o{ Department : "manages (nullable FK)"
    Employee ||--o{ Attendance : "daily logs"
    Employee ||--o{ Leave : "requests"
    Employee ||--o{ LeaveBalance : "annual balances"
    User ||--o{ Leave : "approved_by"
    PayrollPeriod ||--o{ Payroll : "batch contains"
    Employee ||--o{ Payroll : "monthly payslip"
    User ||--o{ PayrollPeriod : "processed_by"
    Employee ||--o{ PerformanceReview : "subject of"
    User ||--o{ PerformanceReview : "reviewer"
    User ||--o{ Notification : "recipient"
    User ||--o{ AuditLog : "actor"
```

---

## Core Models

### `accounts.User`
Extends Django's `AbstractUser` with email as `USERNAME_FIELD`.

| Field | Type / Constraint | Notes |
|---|---|---|
| `email` | `EmailField(unique=True)` | Login identifier (`USERNAME_FIELD`) |
| `username` | `CharField` | Required field |
| `role` | `CharField(choices)` | `admin`, `hr`, `employee` (default: `employee`) |
| `employee` | `OneToOneField(Employee, null=True, SET_NULL)` | `related_name="user_account"`; optional for Admin/HR staff |

### `employees.Department` & `employees.Employee`

**Department**
- `name` (`CharField(100, unique=True)`)
- `manager` (`ForeignKey(Employee, null=True, SET_NULL, related_name="managed_department")`)
- `budget` (`DecimalField(12, 2)`, default `0.00`, `>= 0`)

**Employee**
- `employee_code` (`CharField(20, unique=True)`)
- `name` (`CharField(150)`), `email` (`EmailField(unique=True)`), `phone` (`CharField(20, blank=True)`)
- `department` (`ForeignKey(Department, null=True, SET_NULL, related_name="employees")`)
- `designation` (`CharField(100, blank=True)`)
- `date_of_joining` (`DateField`)
- `salary` (`DecimalField(12, 2)`, `>= 0`): seeds `Payroll.basic_salary` during batch generation
- `status` (`active` | `inactive`, default `active`)

### `attendance.Attendance`
- `employee` (`FK -> Employee, CASCADE`), `date` (`DateField`)
- `check_in`, `check_out` (`TimeField, null=True`)
- `working_hours`, `overtime` (`DecimalField(5, 2)`, default `0.00`)
- `status` (`present` | `absent` | `half_day` | `leave`, default `present`)
- `location` (`CharField(255, null=True)`), `ip_address` (`GenericIPAddressField(null=True)`)
- **Constraints & Rules**:
  - `unique_together = ("employee", "date")` prevents duplicate daily check-ins.
  - `clean()` rejects `check_out <= check_in`.
  - `save()` computes `working_hours` (quantized to `0.01`) and `overtime = max(0, working_hours - 8.00)` (`STANDARD_WORKDAY_HOURS = Decimal("8.00")`).

### `leaves.Leave` & `leaves.LeaveBalance`

**Leave**
- `employee` (`FK -> Employee, CASCADE`)
- `leave_type` (`casual` | `sick` | `paid` | `unpaid`)
- `start_date`, `end_date` (`DateField`), `reason` (`TextField, blank=True`)
- `status` (`pending` | `approved` | `rejected` | `cancelled`, default `pending`)
- `applied_on` (`DateTimeField, auto_now_add`), `approved_by` (`FK -> User, SET_NULL`), `decided_on` (`DateTimeField, null=True`)
- **Computed property**: `days_requested = (end_date - start_date).days + 1`
- **Validation (`clean()`)**:
  - Rejects `end_date < start_date`.
  - Rejects overlapping `pending` or `approved` leave requests for the same employee.

**LeaveBalance**
- `employee` (`FK -> Employee, CASCADE`), `leave_type`, `year` (`IntegerField`)
- `allocated_days`, `used_days` (`DecimalField(5, 1)`, default `0.0`)
- **Constraint**: `unique_together = ("employee", "leave_type", "year")`
- **Computed property**: `remaining_days = allocated_days - used_days` (never stored)
- **Accounting rule**: Decremented **only on approval** (never on application), inside `transaction.atomic()` with `select_for_update()` on both `Leave` and `LeaveBalance`. `unpaid` leave does not consume a `LeaveBalance`.

### `payroll.PayrollPeriod` & `payroll.Payroll`

**PayrollPeriod**
- `month` (`1..12`), `year` (`1900..9999`), `start_date`, `end_date`
- `status` (`draft` | `processing` | `processed` | `paid`, default `draft`)
- `processed_by` (`FK -> User, SET_NULL`), `processed_at` (`DateTimeField, null=True`)
- **Constraint**: `unique_together = ("month", "year")`

**Payroll**
- `employee` (`FK -> Employee, CASCADE`), `period` (`FK -> PayrollPeriod, CASCADE`)
- **Earnings** (`DecimalField(12, 2)`, all `>= 0.00`): `basic_salary`, `housing_allowance`, `transport_allowance`, `medical_allowance`, `bonus`, `overtime_pay`
- **Deductions** (`DecimalField(12, 2)`, all `>= 0.00`): `tax`, `pension`, `other_deductions`
- `generated_on`, `updated_on` (`DateTimeField`)
- **Constraint**: `unique_together = ("employee", "period")`
- **Computed properties** (never stored, never writable):
  - `gross_salary = basic_salary + housing_allowance + transport_allowance + medical_allowance + bonus + overtime_pay`
  - `total_deductions = tax + pension + other_deductions`
  - `net_salary = gross_salary - total_deductions`

### `performance.PerformanceReview`
- `employee` (`FK -> Employee, CASCADE`), `reviewer` (`FK -> User, SET_NULL`)
- `review_period` (`CharField(50)`), `review_date` (`DateField`)
- `rating` (`PositiveSmallIntegerField`, `1..5`)
- `goals`, `strengths`, `areas_for_improvement`, `comments` (`TextField, blank=True`)
- `status` (`draft` | `submitted` | `acknowledged`, default `draft`)
- `acknowledged_at`, `created_at`, `updated_at`
- **Constraint**: `UniqueConstraint(fields=["employee", "review_period"], name="unique_employee_review_period")`

### `notifications.Notification`
- `user` (`FK -> User, CASCADE`), `message` (`TextField`), `is_read` (`BooleanField, default=False`), `created_at`
- `notification_type`: `leave_applied`, `leave_approved`, `leave_rejected`, `payroll_processed`, `performance_review`

### `audit.AuditLog`
- `actor` (`FK -> User, SET_NULL`), `action` (`create` | `update` | `delete`)
- `model_name` (`CharField(50, db_index=True)`), `object_id` (`CharField(64)`), `object_repr` (`CharField(255)`)
- `changes` (`JSONField`, field-level `{"old": ..., "new": ...}` diffs on update)
- `timestamp` (`DateTimeField, auto_now_add, db_index=True`)
- **Scope**: Strictly `Employee`, `Department`, `Leave`, and `Payroll`.

---

## Domain State Machines

### PayrollPeriod Lifecycle
```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> processing : POST /generate/ (idempotent)
    processing --> processing : POST /generate/ (adds missing active employees)
    processing --> processed : POST /process/ (locks rows, notifies employees)
    processed --> paid : POST /mark-paid/ (terminal)
```

### Leave Lifecycle
```mermaid
stateDiagram-v2
    [*] --> pending : POST /leaves/ (notifies Admin & HR)
    pending --> cancelled : PATCH /cancel/ (Employee owner)
    pending --> approved : PATCH /approve/ (Admin/HR; locks & decrements LeaveBalance)
    pending --> rejected : PATCH /reject/ (Admin/HR; notifies Employee)
```

### PerformanceReview Lifecycle
```mermaid
stateDiagram-v2
    [*] --> draft : Created by Admin/HR (hidden from Employee)
    draft --> submitted : POST /submit/ (Admin/HR; visible to & notifies Employee)
    submitted --> acknowledged : POST /acknowledge/ (Employee owner)
```

---

## Query Indexes

In addition to primary keys, foreign keys, and `unique_together` constraints, explicit B-tree indexes accelerate high-traffic filters and dashboard aggregations:

- `notifications.Notification`: `(user, is_read)` (`notif_user_is_read_idx`), for unread badge count & inbox filtering
- `attendance.Attendance`: `(date, status)` (`att_date_status_idx`), for daily KPIs & monthly reports
- `leaves.Leave`: `(status, start_date)` (`leave_status_start_idx`), for pending queue & date-range queries
- `payroll.PayrollPeriod`: `(status)` (`payroll_period_status_idx`), for finalized payroll filtering
- `performance.PerformanceReview`: `(status)` (`perf_review_status_idx`), for submitted/acknowledged review queries
- `audit.AuditLog`: `model_name`, `timestamp`, for Admin audit trail filters & ordering
