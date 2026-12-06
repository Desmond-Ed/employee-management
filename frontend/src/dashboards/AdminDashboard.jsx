import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import OrgSummaryCards from "../components/OrgSummaryCards";
import ReportExportCard from "../components/ReportExportCard";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

const ACTION_BADGE_CLASS = {
  create: "badge-success",
  update: "badge-warning",
  delete: "badge-danger",
};

function formatTimestamp(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString();
}

export default function AdminDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState(null);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const response = await api.get("/audit/");
      const rows = Array.isArray(response.data) ? response.data : response.data?.results ?? [];
      setAuditLogs(rows);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setAuditError(typeof detail === "string" ? detail : "Unable to load audit log.");
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  function handleRefreshAll() {
    reload();
    loadAuditLogs();
  }

  return (
    <DashboardLayout
      title="Admin Dashboard"
      subtitle="Organization-wide metrics, CSV exports, and immutable audit trail."
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefreshAll}
          disabled={loading || auditLoading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
          <OrgSummaryCards data={data} />
        </DataState>

        <ReportExportCard />

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Audit Log</h2>
              <p className="card-subtitle">
                Tracked changes across Employee, Department, Leave, and Payroll records.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadAuditLogs}
              disabled={auditLoading}
            >
              Reload log
            </button>
          </div>

          <DataState
            loading={auditLoading}
            error={auditError}
            isEmpty={auditLogs.length === 0}
            emptyTitle="No audit events yet"
            emptyMessage="Changes to employees, departments, leaves, and payroll will appear here."
            onRetry={loadAuditLogs}
          >
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Model</th>
                    <th>Record</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="font-mono">{formatTimestamp(entry.timestamp)}</td>
                      <td>{entry.actor_email || "System"}</td>
                      <td>
                        <span
                          className={`badge ${
                            ACTION_BADGE_CLASS[entry.action] ?? "badge-neutral"
                          }`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td>{entry.model_name}</td>
                      <td>{entry.object_repr || `#${entry.object_id}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataState>
        </section>
      </div>
    </DashboardLayout>
  );
}
