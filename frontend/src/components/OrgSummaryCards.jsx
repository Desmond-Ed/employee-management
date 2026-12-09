import { Award, Building2, CalendarClock, Clock, Users, Wallet } from "lucide-react";
import { clampPercent, formatMoney } from "../utils/formatters";

export default function OrgSummaryCards({ data }) {
  if (!data) return null;

  const { employees, departments, attendance_today, leaves, payroll, performance } = data;
  const periodLabel = payroll?.latest_period
    ? `${payroll.latest_period.label} (${payroll.latest_period.status})`
    : "No finalized period yet";

  const activePct = clampPercent(employees.active, employees.total);
  const attendanceDenom =
    employees.active > 0
      ? employees.active
      : attendance_today.present +
        attendance_today.absent +
        attendance_today.half_day +
        attendance_today.leave;
  const presentPct = clampPercent(attendance_today.present, attendanceDenom);

  return (
    <section
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      aria-label="Organization KPI summary"
    >
      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Active Employees</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/60">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
            {employees.active} / {employees.total}
          </span>
          <span className="text-xs font-medium text-teal-700">{activePct}% active</span>
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
            <div
              className="h-full rounded-full bg-teal-600 transition-all"
              style={{ width: `${activePct}%` }}
            />
          </div>
          <span className="block text-xs text-zinc-500">{employees.inactive} inactive</span>
        </div>
      </article>

      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Departments</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
          {departments.total}
        </span>
        <span className="text-xs text-zinc-500">Organizational units</span>
      </article>

      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Today&apos;s Attendance</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/60">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
            {attendance_today.present}
          </span>
          <span className="text-xs font-medium text-emerald-700">{presentPct}% present</span>
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${presentPct}%` }}
            />
          </div>
          <span className="block text-xs text-zinc-500">
            {attendance_today.absent} absent · {attendance_today.half_day} half-day ·{" "}
            {attendance_today.leave} on leave
          </span>
        </div>
      </article>

      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Pending Leaves</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-200/60">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
          {leaves.pending}
        </span>
        <span className="text-xs text-zinc-500">
          {leaves.approved_this_month} approved this month
        </span>
      </article>

      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Latest Net Payroll</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/60">
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
          ${formatMoney(payroll.total_net_payroll)}
        </span>
        <span className="text-xs text-zinc-500 capitalize">{periodLabel}</span>
      </article>

      <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-500">Avg Performance</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
            <Award className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
          {performance.average_rating !== null && performance.average_rating !== undefined
            ? `${performance.average_rating} / 5`
            : "—"}
        </span>
        <span className="text-xs text-zinc-500">{performance.total_reviews} total reviews</span>
      </article>
    </section>
  );
}
