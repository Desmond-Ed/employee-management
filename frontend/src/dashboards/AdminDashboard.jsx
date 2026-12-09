import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import DataState from "../components/DataState";
import OrgSummaryCards from "../components/OrgSummaryCards";
import ReportExportCard from "../components/ReportExportCard";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { unwrapRows } from "../utils/apiHelpers";
import { formatTimestamp } from "../utils/formatters";

const ACTION_BADGE_CLASS = {
  create: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  update: "bg-amber-50 text-amber-700 ring-amber-200/70",
  delete: "bg-red-50 text-red-700 ring-red-200/70",
};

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
      setAuditLogs(unwrapRows(response.data));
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
          onClick={handleRefreshAll}
          disabled={loading || auditLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-55"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading || auditLoading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-6">
        <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
          <OrgSummaryCards data={data} />
        </DataState>

        <ReportExportCard />

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Recent Audit Log
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Tracked changes across Employee, Department, Leave, and Payroll records.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadAuditLogs}
              disabled={auditLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${auditLoading ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>Reload log</span>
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
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Model</th>
                  <th className="px-5 py-3">Record</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {auditLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                  >
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-500 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Timestamp
                      </span>
                      <span>{formatTimestamp(entry.timestamp)}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Actor
                      </span>
                      <span className="truncate font-medium">{entry.actor_email || "System"}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Action
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                          ACTION_BADGE_CLASS[entry.action] ??
                          "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                        }`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Model
                      </span>
                      <span>{entry.model_name}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Record
                      </span>
                      <span>{entry.object_repr || `#${entry.object_id}`}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataState>
        </section>
      </div>
    </DashboardLayout>
  );
}
