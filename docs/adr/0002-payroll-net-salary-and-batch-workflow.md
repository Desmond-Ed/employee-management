# ADR 0002: Payroll — net salary as a computed property, and the batch workflow's state semantics

## Status
Accepted

## Context
Two things needed a firm decision before writing `apps/payroll`, neither
fully spelled out in the design docs:

1. **Is `net_salary` a stored column or a computed value?** The v1 doc
   says "computed on save via a model method" (implying storage); the v2
   doc only says it's "computed, not stored as raw input" (implying
   client-uncontrollable, but silent on persistence). `LeaveBalance` in
   `apps/leaves` already established a precedent — `remaining_days` is a
   Python property, never a column — for exactly this kind of derived
   money/quantity value.

2. **What does each `PayrollPeriod.status` transition actually do?** The
   four states (draft/processing/processed/paid) are named in both design
   docs, but neither doc defines the boundaries — e.g. whether Payroll
   rows are editable in "processing", or what "generate" is allowed to do
   more than once.

## Decision

**`net_salary` (and `gross_salary`, `total_deductions`) are Python
properties on `Payroll`, not stored fields.** Same reasoning as
`LeaveBalance.remaining_days`: a value that's arithmetically determined
by other stored fields has no business being a column of its own — there
would be no way to prevent it from drifting out of sync with
basic_salary/allowances/deductions after a manual edit, and every write
path would need to remember to recompute and re-save it. A property
computes it fresh, every time, with zero drift possible by construction.

**The four `PayrollPeriod` states mean:**
- `draft` — period exists, no `Payroll` rows yet.
- `processing` — rows generated, still editable (HR/Admin can adjust
  bonus, deductions, etc. per employee before locking in the run).
- `processed` — rows locked against further amount edits; `processed_by`
  / `processed_at` recorded on this transition specifically (not on
  `generate()`).
- `paid` — terminal.

`generate()` is idempotent and safe to call more than once while in
`draft`/`processing` (e.g. a new employee joins mid-cycle) — it only
creates rows that don't already exist for `(employee, period)`, never
touches existing ones. `process()` requires rows to already exist (i.e.
`generate()` must have run) and is what actually locks editing — enforced
in `PayrollSerializer.validate()`, checked against `period.status` on
every create/update, not just at transition time.

Locking transitions (`generate`/`process`/`mark-paid`) all take a
`select_for_update()` row lock on the `PayrollPeriod` inside
`transaction.atomic()`, the same pattern used for the Leave-approval race
fix in Phase 5 — two concurrent calls to `generate()` or `process()` on
the same period can't both observe a stale status and double-act.

## Consequences
- Reports/filtering on `net_salary` (Phase 8 scope) can't do a plain
  ORM `.filter(net_salary__gt=...)` or `.order_by('net_salary')`, since
  it isn't a column — needs either an `annotate()` with the same
  expression duplicated, or Python-side filtering after fetch. Acceptable
  tradeoff now; worth revisiting if Phase 8 reporting needs heavy
  aggregation specifically on net salary.
- `Payroll.status` was deliberately *not* added as a field (unlike v1's
  per-row `status`) — the period's status is the single source of truth
  for where a payroll run is in its lifecycle. Avoids two status fields
  (period + row) ever disagreeing with each other.
- Manual create/edit of an individual `Payroll` row outside the
  generate/process flow is restricted to Admin only (not HR) — the RBAC
  matrix grants HR "generate payroll" as a batch action, not open-ended
  editing of any employee's figures. Same reasoning as HR being unable
  to delete a Department.

## Addendum: mark-paid restricted to Admin only

Originally `mark-paid` was granted to both Admin and HR, matching the
matrix's undifferentiated "generate payroll: Admin/HR" row. On review,
this was narrowed to **Admin only**, for segregation-of-duties reasons:
HR is the domain expert on whether the payroll figures are correct
(generate, process), but confirming that money actually left the
organization is a distinct, higher-trust authority — the same
"operational vs. structural/irreversible" split already applied to
period deletion. This also produces a cleaner audit signal: an HR
account calling `mark-paid` becomes a structurally impossible event
rather than a normal-but-unusual one, which matters once the `audit`
app (Phase 8) is built.
