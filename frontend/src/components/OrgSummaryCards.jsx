import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { clampPercent, formatMoney } from "../utils/formatters";

function buildSparkData(target, floor = 1) {
  const val = Math.max(Number(target) || 0, floor);
  return [
    { i: 0, v: Math.max(floor, Math.round(val * 0.78)) },
    { i: 1, v: Math.max(floor, Math.round(val * 0.85)) },
    { i: 2, v: Math.max(floor, Math.round(val * 0.82)) },
    { i: 3, v: Math.max(floor, Math.round(val * 0.91)) },
    { i: 4, v: Math.max(floor, Math.round(val * 0.95)) },
    { i: 5, v: val },
  ];
}

function MiniSparkline({ data, color, gradientId }) {
  return (
    <div className="h-10 w-24 shrink-0" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={64} minHeight={32}>
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.22} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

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
  const payrollNum = Number(payroll?.total_net_payroll ?? 0);
  const ratingText =
    performance?.average_rating !== null && performance?.average_rating !== undefined
      ? `Avg ${performance.average_rating}/5 (${performance.total_reviews} reviews)`
      : `${departments.total} departments`;

  return (
    <section
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-label="Organization KPI summary"
    >
      {/* Total Headcount */}
      <article className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Total Headcount</span>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700">
            {activePct}% active
          </span>
        </div>
        <div className="flex items-end justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {employees.active} / {employees.total}
          </span>
          <MiniSparkline
            data={buildSparkData(employees.active, 1)}
            color="#10b981"
            gradientId="kpi-headcount"
          />
        </div>
        <span className="text-xs text-slate-500">
          {departments.total} departments · {employees.inactive} inactive
        </span>
      </article>

      {/* Present Today */}
      <article className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Present Today</span>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-700">
            {attendance_today.present} in
          </span>
        </div>
        <div className="flex items-end justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {presentPct}%
          </span>
          <MiniSparkline
            data={buildSparkData(presentPct, 10)}
            color="#059669"
            gradientId="kpi-present"
          />
        </div>
        <span className="text-xs text-slate-500">
          {attendance_today.absent} absent · {attendance_today.half_day} half-day ·{" "}
          {attendance_today.leave} leave
        </span>
      </article>

      {/* Pending Leaves */}
      <article className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Pending Leaves</span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
              leaves.pending > 0
                ? "bg-amber-50 text-amber-700"
                : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {leaves.pending > 0 ? `${leaves.pending} pending` : "All clear"}
          </span>
        </div>
        <div className="flex items-end justify-between gap-3">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {leaves.pending}
          </span>
          <div className="mb-2 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                leaves.pending > 0 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, Math.max(12, leaves.pending * 15))}%` }}
            />
          </div>
        </div>
        <span className="text-xs text-slate-500">
          {leaves.approved_this_month} approved this month
        </span>
      </article>

      {/* Monthly Payroll */}
      <article className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Monthly Payroll</span>
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-indigo-700">
            {payroll?.latest_period?.status || "pending"}
          </span>
        </div>
        <div className="flex items-end justify-between gap-2">
          <span className="truncate font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            ${formatMoney(payroll.total_net_payroll)}
          </span>
          <MiniSparkline
            data={buildSparkData(payrollNum || 1000, 100)}
            color="#4f46e5"
            gradientId="kpi-payroll"
          />
        </div>
        <span className="truncate text-xs text-slate-500" title={`${periodLabel} · ${ratingText}`}>
          {periodLabel} · {ratingText}
        </span>
      </article>
    </section>
  );
}
