import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import OrgSummaryCards from "../components/OrgSummaryCards";
import ReportExportCard from "../components/ReportExportCard";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

export default function HRDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const loadPendingLeaves = useCallback(async () => {
    setLeavesLoading(true);
    setLeavesError(null);
    try {
      const response = await api.get("/leaves/?status=pending");
      const rows = Array.isArray(response.data) ? response.data : response.data?.results ?? [];
      setPendingLeaves(rows);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setLeavesError(typeof detail === "string" ? detail : "Unable to load pending leave requests.");
    } finally {
      setLeavesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPendingLeaves();
  }, [loadPendingLeaves]);

  async function handleLeaveDecision(leaveId, decision) {
    setActionId(leaveId);
    setActionError(null);
    try {
      await api.patch(`/leaves/${leaveId}/${decision}/`);
      await Promise.all([loadPendingLeaves(), reload()]);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setActionError(
        typeof detail === "string" ? detail : `Unable to ${decision} leave request #${leaveId}.`
      );
    } finally {
      setActionId(null);
    }
  }

  function handleRefreshAll() {
    reload();
    loadPendingLeaves();
  }

  return (
    <DashboardLayout
      title="HR Dashboard"
      subtitle="Workforce metrics, pending leave approvals, and CSV report exports."
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefreshAll}
          disabled={loading || leavesLoading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
          <OrgSummaryCards data={data} />
        </DataState>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Pending Leave Requests</h2>
              <p className="card-subtitle">
                Review and approve or reject employee leave applications.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadPendingLeaves}
              disabled={leavesLoading}
            >
              Reload queue
            </button>
          </div>

          {actionError && (
            <div className="card-body" style={{ paddingBottom: 0 }}>
              <div className="alert alert-error" role="alert">
                {actionError}
              </div>
            </div>
          )}

          <DataState
            loading={leavesLoading}
            error={leavesError}
            isEmpty={pendingLeaves.length === 0}
            emptyTitle="All caught up"
            emptyMessage="There are no pending leave requests waiting for review."
            onRetry={loadPendingLeaves}
          >
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Reason</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingLeaves.map((leave) => {
                    const busy = actionId === leave.id;
                    return (
                      <tr key={leave.id}>
                        <td>
                          <div>{leave.employee_name}</div>
                          <div className="font-mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                            {leave.employee_code}
                          </div>
                        </td>
                        <td>{leave.department_name || "—"}</td>
                        <td>
                          <span className="badge badge-accent">{leave.leave_type}</span>
                        </td>
                        <td className="font-mono">
                          {leave.start_date} → {leave.end_date}
                        </td>
                        <td className="font-mono">{leave.days_requested}</td>
                        <td>{leave.reason || "—"}</td>
                        <td>
                          <div className="btn-group">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={actionId !== null}
                              onClick={() => handleLeaveDecision(leave.id, "approve")}
                            >
                              {busy ? "Working…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={actionId !== null}
                              onClick={() => handleLeaveDecision(leave.id, "reject")}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataState>
        </section>

        <ReportExportCard />
      </div>
    </DashboardLayout>
  );
}
