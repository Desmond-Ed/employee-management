import { useState } from "react";
import DataState from "../components/DataState";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { downloadBlob } from "../utils/download";

function formatMoney(val) {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return val ?? "0.00";
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function EmployeeDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceMessage, setAttendanceMessage] = useState(null);
  const [attendanceError, setAttendanceError] = useState(null);
  const [downloadingSlip, setDownloadingSlip] = useState(false);
  const [slipError, setSlipError] = useState(null);

  async function handleAttendanceAction(endpoint, successLabel) {
    setAttendanceBusy(true);
    setAttendanceMessage(null);
    setAttendanceError(null);
    try {
      await api.post(`/attendance/${endpoint}/`);
      setAttendanceMessage(successLabel);
      await reload();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setAttendanceError(typeof detail === "string" ? detail : "Unable to update attendance.");
    } finally {
      setAttendanceBusy(false);
    }
  }

  async function handleDownloadPayslip(payrollId) {
    setDownloadingSlip(true);
    setSlipError(null);
    try {
      await downloadBlob(`/payroll/${payrollId}/slip/`, `payslip-${payrollId}.pdf`);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setSlipError(typeof detail === "string" ? detail : "Unable to download payslip PDF.");
    } finally {
      setDownloadingSlip(false);
    }
  }

  const employee = data?.employee;
  const att = data?.attendance_this_month;
  const balances = data?.leave_balances ?? [];
  const latestPayroll = data?.latest_payroll;

  return (
    <DashboardLayout
      title="Employee Dashboard"
      subtitle="Personal attendance, leave balances, payslips, and notifications."
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={reload}
          disabled={loading}
        >
          Refresh
        </button>
      }
    >
      <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
        {data && data.linked === false ? (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Profile Not Linked</h2>
                <p className="card-subtitle">Employee record required for self-service features</p>
              </div>
              <span className="badge badge-warning">Unlinked</span>
            </div>
            <div className="card-body">
              <div className="alert alert-warning" role="status">
                Your user account is not currently linked to an employee profile. Please contact HR
                or an administrator to link your account.
              </div>
            </div>
          </section>
        ) : (
          data && (
            <div className="dashboard-stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{employee?.name}</h2>
                    <p className="card-subtitle">
                      {employee?.designation || "Team Member"}
                      {employee?.department ? ` · ${employee.department}` : ""}
                    </p>
                  </div>
                  <span className="badge badge-accent font-mono">{employee?.employee_code}</span>
                </div>
                <div className="card-body">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 16,
                    }}
                  >
                    <div>
                      <div className="stat-label" style={{ marginBottom: 4 }}>
                        Today&apos;s Attendance
                      </div>
                      <p style={{ fontSize: 14, color: "var(--ink-secondary)" }}>
                        {att?.checked_out_today
                          ? "Checked in and checked out for today."
                          : att?.checked_in_today
                            ? "Checked in — remember to check out at the end of your shift."
                            : "You have not checked in yet today."}
                      </p>
                    </div>
                    <div className="btn-group">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={attendanceBusy || Boolean(att?.checked_in_today)}
                        onClick={() => handleAttendanceAction("check-in", "Checked in for today.")}
                      >
                        {attendanceBusy && !att?.checked_in_today ? "Checking in…" : "Check In"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={
                          attendanceBusy || !att?.checked_in_today || Boolean(att?.checked_out_today)
                        }
                        onClick={() =>
                          handleAttendanceAction("check-out", "Checked out for today.")
                        }
                      >
                        {attendanceBusy && att?.checked_in_today ? "Checking out…" : "Check Out"}
                      </button>
                    </div>
                  </div>

                  {attendanceMessage && (
                    <div className="alert alert-success" role="status" style={{ marginTop: 14 }}>
                      {attendanceMessage}
                    </div>
                  )}
                  {attendanceError && (
                    <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
                      {attendanceError}
                    </div>
                  )}
                </div>
              </section>

              <section className="stat-grid" aria-label="My monthly summary">
                <article className="stat-card">
                  <span className="stat-label">Attendance This Month</span>
                  <span className="stat-value">{att?.days_present ?? 0} days</span>
                  <span className="stat-meta font-mono">
                    {att?.total_working_hours ?? "0.00"} hrs logged
                  </span>
                </article>

                <article className="stat-card">
                  <span className="stat-label">Unread Notifications</span>
                  <span className="stat-value">{data.unread_notifications ?? 0}</span>
                  <span className="stat-meta">Account alerts &amp; updates</span>
                </article>

                <article className="stat-card">
                  <span className="stat-label">Pending Acknowledgements</span>
                  <span className="stat-value">{data.pending_acknowledgements ?? 0}</span>
                  <span className="stat-meta">Submitted performance reviews</span>
                </article>
              </section>

              <div className="dashboard-split">
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Leave Balances</h2>
                      <p className="card-subtitle">Current year leave entitlement &amp; usage.</p>
                    </div>
                  </div>
                  {balances.length === 0 ? (
                    <div className="data-state">
                      <p className="data-state-title">No leave balances</p>
                      <p className="data-state-message">
                        No leave allocations have been configured for the current year.
                      </p>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="ems-table">
                        <thead>
                          <tr>
                            <th>Type</th>
                            <th>Year</th>
                            <th>Allocated</th>
                            <th>Used</th>
                            <th>Remaining</th>
                          </tr>
                        </thead>
                        <tbody>
                          {balances.map((item) => (
                            <tr key={`${item.leave_type}-${item.year}`}>
                              <td>
                                <span className="badge badge-accent">{item.leave_type}</span>
                              </td>
                              <td className="font-mono">{item.year}</td>
                              <td className="font-mono">{item.allocated_days}</td>
                              <td className="font-mono">{item.used_days}</td>
                              <td className="font-mono" style={{ fontWeight: 600 }}>
                                {item.remaining_days}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Latest Finalized Payslip</h2>
                      <p className="card-subtitle">
                        {latestPayroll ? latestPayroll.period_label : "Payroll summary"}
                      </p>
                    </div>
                    {latestPayroll && (
                      <span className="badge badge-success">{latestPayroll.period_status}</span>
                    )}
                  </div>

                  {!latestPayroll ? (
                    <div className="data-state">
                      <p className="data-state-title">No finalized payslip yet</p>
                      <p className="data-state-message">
                        Your payslip will appear here once a payroll period is processed.
                      </p>
                    </div>
                  ) : (
                    <div className="card-body">
                      <div className="key-value-list">
                        <div className="kv-item">
                          <span className="kv-label">Gross Salary</span>
                          <span className="kv-value font-mono">
                            ${formatMoney(latestPayroll.gross_salary)}
                          </span>
                        </div>
                        <div className="kv-item">
                          <span className="kv-label">Deductions</span>
                          <span className="kv-value font-mono">
                            ${formatMoney(latestPayroll.total_deductions)}
                          </span>
                        </div>
                        <div className="kv-item">
                          <span className="kv-label">Net Salary</span>
                          <span className="kv-value font-mono">
                            ${formatMoney(latestPayroll.net_salary)}
                          </span>
                        </div>
                      </div>

                      <div style={{ marginTop: 20 }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={downloadingSlip}
                          onClick={() => handleDownloadPayslip(latestPayroll.id)}
                        >
                          {downloadingSlip ? "Downloading PDF…" : "Download Payslip PDF"}
                        </button>
                      </div>

                      {slipError && (
                        <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>
                          {slipError}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )
        )}
      </DataState>
    </DashboardLayout>
  );
}
