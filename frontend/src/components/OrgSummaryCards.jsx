function formatCurrency(amountStr) {
  const num = Number(amountStr ?? 0);
  if (Number.isNaN(num)) return amountStr ?? "0.00";
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function OrgSummaryCards({ data }) {
  if (!data) return null;

  const { employees, departments, attendance_today, leaves, payroll, performance } = data;
  const periodLabel = payroll?.latest_period
    ? `${payroll.latest_period.label} (${payroll.latest_period.status})`
    : "No finalized period yet";

  return (
    <section className="stat-grid" aria-label="Organization KPI summary">
      <article className="stat-card">
        <span className="stat-label">Active Employees</span>
        <span className="stat-value">
          {employees.active} / {employees.total}
        </span>
        <span className="stat-meta">{employees.inactive} inactive</span>
      </article>

      <article className="stat-card">
        <span className="stat-label">Departments</span>
        <span className="stat-value">{departments.total}</span>
        <span className="stat-meta">Organizational units</span>
      </article>

      <article className="stat-card">
        <span className="stat-label">Today&apos;s Attendance</span>
        <span className="stat-value">{attendance_today.present}</span>
        <span className="stat-meta">
          {attendance_today.absent} absent · {attendance_today.half_day} half-day ·{" "}
          {attendance_today.leave} on leave
        </span>
      </article>

      <article className="stat-card">
        <span className="stat-label">Pending Leaves</span>
        <span className="stat-value">{leaves.pending}</span>
        <span className="stat-meta">{leaves.approved_this_month} approved this month</span>
      </article>

      <article className="stat-card">
        <span className="stat-label">Latest Net Payroll</span>
        <span className="stat-value">${formatCurrency(payroll.total_net_payroll)}</span>
        <span className="stat-meta">{periodLabel}</span>
      </article>

      <article className="stat-card">
        <span className="stat-label">Avg Performance</span>
        <span className="stat-value">
          {performance.average_rating !== null && performance.average_rating !== undefined
            ? `${performance.average_rating} / 5`
            : "—"}
        </span>
        <span className="stat-meta">{performance.total_reviews} total reviews</span>
      </article>
    </section>
  );
}
