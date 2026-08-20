import AppLayout, { PageHeader } from "../layouts/AppLayout";
import DataState from "../components/DataState";
import { useDashboardSummary } from "../hooks/useDashboardSummary";

export default function HRDashboard() {
  const { data, loading, error } = useDashboardSummary();

  return (
    <AppLayout roleClass="hr">
      <PageHeader roleClass="hr" title="Operations" />
      <DataState loading={loading} error={error}>
        {data && (
          <>
            <div className="stat-grid">
              <div className="stat-tile">
                <div className="label">Pending leave requests</div>
                <div className="value mono">{data.pending_leave_requests}</div>
              </div>
              <div className="stat-tile">
                <div className="label">Present today</div>
                <div className="value mono">{data.todays_attendance.present}</div>
              </div>
              <div className="stat-tile">
                <div className="label">Absent today</div>
                <div className="value mono">{data.todays_attendance.absent}</div>
              </div>
            </div>

            <div className="section">
              <div className="section-label">Current payroll period</div>
              <div className="card">
                {data.current_payroll_period ? (
                  <div className="ledger-row">
                    <span className="primary">{data.current_payroll_period.label}</span>
                    <span className={`badge badge-${data.current_payroll_period.status}`}>
                      {data.current_payroll_period.status}
                    </span>
                  </div>
                ) : (
                  <div className="empty-state">No payroll periods yet.</div>
                )}
              </div>
            </div>

            <div className="section">
              <div className="section-label">Upcoming performance reviews</div>
              <div className="card">
                {data.upcoming_performance_reviews.length === 0 ? (
                  <div className="empty-state">Nothing scheduled.</div>
                ) : (
                  data.upcoming_performance_reviews.map((review) => (
                    <div className="ledger-row" key={review.id}>
                      <span className="primary">{review.employee__name}</span>
                      <span className="mono secondary">{review.review_date}</span>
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
