import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CalendarClock, Check, RefreshCw, X } from "lucide-react";
import DataState from "../components/DataState";
import OrgSummaryCards from "../components/OrgSummaryCards";
import ReportExportCard from "../components/ReportExportCard";
import Avatar from "../components/ui/Avatar";
import { useToast } from "../components/ui/useToast";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { unwrapRows } from "../utils/apiHelpers";

export default function HRDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const toast = useToast();

  const loadPendingLeaves = useCallback(async () => {
    setLeavesLoading(true);
    setLeavesError(null);
    try {
      const response = await api.get("/leaves/?status=pending");
      setPendingLeaves(unwrapRows(response.data));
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
      toast.success(
        decision === "approve" ? "Leave request approved." : "Leave request rejected.",
      );
      await Promise.all([loadPendingLeaves(), reload()]);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg =
        typeof detail === "string" ? detail : `Unable to ${decision} leave request #${leaveId}.`;
      setActionError(msg);
      toast.error(msg);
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
          onClick={handleRefreshAll}
          disabled={loading || leavesLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-55"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading || leavesLoading ? "animate-spin" : ""}`}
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

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    Pending Leave Requests
                  </h2>
                  {pendingLeaves.length > 0 && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/70">
                      {pendingLeaves.length}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Review and approve or reject employee leave applications.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadPendingLeaves}
              disabled={leavesLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${leavesLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Reload queue</span>
            </button>
          </div>

          {actionError && (
            <div className="border-b border-zinc-100 px-5 py-3">
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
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
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Dates</th>
                  <th className="px-5 py-3">Days</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {pendingLeaves.map((leave) => {
                  const busy = actionId === leave.id;
                  return (
                    <tr
                      key={leave.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={leave.employee_name} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-950">{leave.employee_name}</div>
                            <div className="font-mono text-xs text-zinc-500">
                              {leave.employee_code}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Department
                        </span>
                        <span>{leave.department_name || "—"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Type
                        </span>
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-amber-800 ring-1 ring-inset ring-amber-200/70">
                          {leave.leave_type}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Dates
                        </span>
                        <span>
                          {leave.start_date} → {leave.end_date}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-900 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Days
                        </span>
                        <span>{leave.days_requested}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Reason
                        </span>
                        <span className="truncate">{leave.reason || "—"}</span>
                      </td>
                      <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={actionId !== null}
                            onClick={() => handleLeaveDecision(leave.id, "approve")}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-55"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{busy ? "Working…" : "Approve"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionId !== null}
                            onClick={() => handleLeaveDecision(leave.id, "reject")}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-55"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>

        <ReportExportCard />
      </div>
    </DashboardLayout>
  );
}
