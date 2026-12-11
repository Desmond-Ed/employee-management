import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import DataState from "../components/DataState";
import ExecutiveBentoGrid from "../components/ExecutiveBentoGrid";
import OrgSummaryCards from "../components/OrgSummaryCards";
import ReportExportCard from "../components/ReportExportCard";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { unwrapRows } from "../utils/apiHelpers";

export default function HRDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);

  const loadPendingLeaves = useCallback(async () => {
    setLeavesLoading(true);
    try {
      const response = await api.get("/leaves/?status=pending");
      setPendingLeaves(unwrapRows(response.data));
    } catch {
      setPendingLeaves([]);
    } finally {
      setLeavesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPendingLeaves();
  }, [loadPendingLeaves]);

  async function handleRefreshAll() {
    await Promise.all([reload(), loadPendingLeaves()]);
  }

  const effectivePending =
    pendingLeaves.length > 0 ? pendingLeaves : (data?.pending_approvals ?? []);

  return (
    <DashboardLayout
      title="HR Dashboard"
      subtitle="Workforce analytics, pending leave approvals, and CSV report exports."
      actions={
        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={loading || leavesLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-55"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading || leavesLoading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-5">
        <ReportExportCard compact />

        <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
          <div className="space-y-5">
            <OrgSummaryCards data={data} />
            <ExecutiveBentoGrid
              departmentHeadcount={data?.department_headcount ?? []}
              whoIsOutToday={data?.who_is_out_today ?? []}
              pendingLeaves={effectivePending}
              onLeaveDecided={handleRefreshAll}
            />
          </div>
        </DataState>
      </div>
    </DashboardLayout>
  );
}
