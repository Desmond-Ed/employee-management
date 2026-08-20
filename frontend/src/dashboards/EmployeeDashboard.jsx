import AppLayout, { PageHeader } from "../layouts/AppLayout";
import DataState from "../components/DataState";
import { useDashboardSummary } from "../hooks/useDashboardSummary";

export default function EmployeeDashboard() {
  const { data, loading, error } = useDashboardSummary();

  return (
    <AppLayout roleClass="employee">
      <PageHeader roleClass="employee" title="My workspace" />
      <DataState loading={loading} error={error}>
        {data?.detail && <div className="empty-state">{data.detail}</div>}

        {data && !data.detail && (
          <>
            <div className="stat-grid">
              <div className="stat-tile">
                <div className="label">Today</div>
                <div className="value mono" style={{ fontSize: 16 }}>
                  {data.today_attendance.checked_out
                    ? "Checked out"
                    : data.today_attendance.checked_in
                      ? "Checked in"
                      : "Not checked in"}
                </div>
              </div>
              <div className="stat-tile">
                <div className="label">Latest rating</div>
                <div className="value mono">
                  {data.latest_performance_rating != null ? `${data.latest_performance_rating}/5` : "—"}
                </div>
              </div>
              <div className="stat-tile">
                <div className="label">Unread notifications</div>
                <div className="value mono">{data.unread_notifications}</div>
              </div>
            </div>

            <div className="section">
              <div className="section-label">Leave balance</div>
              <div className="card">
                {data.leave_balances.length === 0 ? (
                  <div className="empty-state">No leave balance allocated yet.</div>
                ) : (
                  data.leave_balances.map((balance) => (
                    <div className="ledger-row" key={balance.leave_type}>
                      <span className="primary" style={{ textTransform: "capitalize" }}>
                        {balance.leave_type}
                      </span>
                      <span className="mono secondary">
                        {balance.used} / {balance.allocated} used
                      </span>
                      <span className="mono" style={{ fontWeight: 500 }}>{balance.remaining} left</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="section">
              <div className="section-label">Latest payslip</div>
              <div className="card">
                {data.latest_payslip ? (
                  <div className="ledger-row">
                    <span className="primary">{data.latest_payslip.period}</span>
                    <span className="mono" style={{ fontWeight: 500 }}>
                      ${data.latest_payslip.net_salary}
                    </span>
                  </div>
                ) : (
                  <div className="empty-state">No payslips yet.</div>
                )}
              </div>
            </div>
          </>
        )}
      </DataState>
    </AppLayout>
  );
}
