import AppLayout, { PageHeader } from "../layouts/AppLayout";
import DataState from "../components/DataState";
import { useDashboardSummary } from "../hooks/useDashboardSummary";

const ACTION_BADGE = {
  created: "badge-approved",
  updated: "badge-processing",
  deleted: "badge-rejected",
  approved: "badge-approved",
  rejected: "badge-rejected",
};

function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function AdminDashboard() {
  const { data, loading, error } = useDashboardSummary();

  return (
    <AppLayout roleClass="admin">
      <PageHeader roleClass="admin" title="Overview" />
      <DataState loading={loading} error={error}>
        {data && (
          <>
            <div className="stat-grid">
              <div className="stat-tile">
                <div className="label">Active employees</div>
                <div className="value mono">{data.total_employees}</div>
              </div>
              <div className="stat-tile">
                <div className="label">Departments</div>
                <div className="value mono">{data.total_departments}</div>
              </div>
              <div className="stat-tile">
                <div className="label">Present today</div>
                <div className="value mono">{data.present_today}</div>
              </div>
              <div className="stat-tile">
                <div className="label">On leave today</div>
                <div className="value mono">{data.on_leave_today}</div>
              </div>
            </div>

            <div className="section">
              <div className="section-label">Department distribution</div>
              <div className="card">
                {data.department_distribution.length === 0 ? (
                  <div className="empty-state">No departments yet.</div>
                ) : (
                  data.department_distribution.map((row) => {
                    const max = Math.max(...data.department_distribution.map((r) => r.count), 1);
                    return (
                      <div className="ledger-row" key={row.department}>
                        <span className="primary">{row.department}</span>
                        <div className="bar-track">
                          <div className="bar-fill" style={{ width: `${(row.count / max) * 100}%` }} />
                        </div>
                        <span className="mono secondary">{row.count}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="section">
              <div className="section-label">Payroll overview</div>
              <div className="card">
                {data.payroll_overview ? (
                  <div className="ledger-row">
                    <span className="primary">{data.payroll_overview.period}</span>
                    <span className={`badge badge-${data.payroll_overview.status}`}>
                      {data.payroll_overview.status}
                    </span>
                    <span className="mono secondary">
                      {data.payroll_overview.employee_count} employees
                    </span>
                  </div>
                ) : (
                  <div className="empty-state">No payroll periods yet.</div>
                )}
              </div>
            </div>

            <div className="section">
              <div className="section-label">Recent activity</div>
              <div className="card">
                {data.recent_activity.length === 0 ? (
                  <div className="empty-state">Nothing logged yet.</div>
                ) : (
                  data.recent_activity.map((entry) => (
                    <div className="ledger-row" key={entry.id}>
                      <span className={`badge ${ACTION_BADGE[entry.action] ?? "badge-draft"}`}>
                        {entry.action}
                      </span>
                      <span className="primary" style={{ flex: 1, marginLeft: 10 }}>
                        {entry.entity} #{entry.entity_id}
                        {entry.user_email ? ` — ${entry.user_email}` : ""}
                      </span>
                      <span className="mono secondary">{timeAgo(entry.timestamp)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </DataState>
    </AppLayout>
  );
}
