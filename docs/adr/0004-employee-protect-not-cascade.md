# ADR 0003: Employee's fact-table foreign keys are PROTECT, not CASCADE

## Status
Accepted

## Context
During an adversarial QA pass across Phases 6–7 (prompted by a review
request, not a scheduled phase gate), three related bugs were found and
confirmed by reproduction before being fixed:

1. Deleting an individual `Payroll` row bypassed the processed/paid
   edit-lock, because `DestroyModelMixin.destroy()` never calls the
   serializer's `validate()`.
2. `PayrollPeriod.generate()` against zero eligible employees still
   advanced `draft -> processing`, permanently stranding the period
   (unrecoverable: `process()` requires rows, `destroy()` only allows
   drafts).
3. Editing or deleting an *approved* `Leave` via the generic Admin
   correction path silently desynced `LeaveBalance.used_days` — decremented
   at approval time from `days_requested`, which is computed live from
   `start_date`/`end_date`, not stored.

Fixing (1) and (3) added row-level locks in `views.py` (blocking
edit/delete once a `Payroll` row's period is processed/paid, or once a
`Leave` is approved). But those locks only guard the row's *own*
update/destroy path. They do nothing to stop the row from disappearing
via a **cascade** — and every fact table referencing `Employee`
(`Attendance`, `Leave`, `LeaveBalance`, `Payroll`, `PerformanceReview`)
originally used `on_delete=CASCADE`. Confirmed by reproduction: deleting
an `Employee` who had a **paid** `Payroll` row and an **approved**
`Leave` cascaded straight through and silently deleted both — completely
bypassing the row-level locks just added, since a DB-level cascade never
touches any view or serializer at all.

## Decision

**Every Employee-referencing FK on a fact table now uses
`on_delete=models.PROTECT`** instead of `CASCADE`:
`Attendance.employee`, `Leave.employee`, `LeaveBalance.employee`,
`Payroll.employee`, `PerformanceReview.employee`,
`PerformanceReview.reviewer`.

The underlying reasoning is a standard data-modeling distinction:
`Employee` is a **dimension** (an entity other records reference to
describe who/what they're about); `Attendance`, `Leave`, `Payroll`, and
`PerformanceReview` are **fact tables** (historical events/transactions
tied to that dimension). Every report the project's own design docs
describe for Phase 8 — payroll cost trends, attrition, leave
utilization, rating history — depends on those facts surviving past the
employee's departure from the org. Cascading their deletion away is
exactly backwards: the single most common real-world reason to want to
"delete" an employee (they left) is also the case where their historical
facts matter *most* for later reporting.

`Employee` already has a `status` field (`active`/`inactive`) —
`payroll.generate()` already respects it when selecting who gets a
payroll row for a new period. That's the correct offboarding mechanism.
Hard deletion via `DELETE /api/v1/employees/{id}/` stays available, but
is now only usable for genuine data-entry mistakes (an Employee created
with no history attached yet) — exactly what `PROTECT` allows, since it
only blocks deletion when related rows actually exist.

`EmployeeViewSet.destroy()` catches the resulting `ProtectedError` and
returns a clean 400 with an actionable message ("...set their status to
'inactive' instead") rather than letting it surface as an unhandled 500
— consistent with the project's established standard for query-param and
input validation (see the Phase 5 QA notes on non-numeric filter params).

## Consequences
- An Admin can no longer hard-delete an employee who has *any*
  attendance, leave, payroll, or performance history — this is
  intentional, not a gap. The RBAC matrix's "Delete employees: Admin
  Yes" still holds; it's now scoped to employees with no history, which
  is the only case where hard deletion is actually safe.
- `Employee.department` and `Department.manager` remain `SET_NULL` —
  unaffected by this decision. `Employee` is the dimension being
  protected *from* upstream deletion, not deleted *from* in that
  relationship; deleting a Department shouldn't delete employees, it
  should just unlink them, which `SET_NULL` already does correctly.
- If a genuine "purge this employee's data" requirement ever comes up
  (e.g. a real GDPR-style erasure request), it needs a deliberate,
  explicit workflow — not a silent cascade. Out of scope for now; noting
  it so it isn't accidentally reintroduced by reverting this decision
  without thinking it through again.
