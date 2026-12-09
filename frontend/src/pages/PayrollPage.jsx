import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, unwrapRows } from "../utils/apiHelpers";
import { downloadBlob } from "../utils/download";
import { formatMoney } from "../utils/formatters";

const PERIOD_BADGE_CLASS = {
  draft: "bg-zinc-100 text-zinc-700 ring-zinc-200/70",
  processing: "bg-amber-50 text-amber-700 ring-amber-200/70",
  processed: "bg-teal-50 text-teal-700 ring-teal-200/70",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
};

function formatPeriodMonth(year, month) {
  if (!year || !month) return "—";
  const dt = new Date(year, month - 1, 1);
  if (Number.isNaN(dt.getTime())) return `${year}-${String(month).padStart(2, "0")}`;
  return dt.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function getDefaultPeriodFields() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const padMonth = String(month).padStart(2, "0");
  const lastDay = new Date(year, month, 0).getDate();
  return {
    month: String(month),
    year: String(year),
    start_date: `${year}-${padMonth}-01`,
    end_date: `${year}-${padMonth}-${String(lastDay).padStart(2, "0")}`,
  };
}

export default function PayrollPage() {
  const { role } = useAuth();
  const toast = useToast();
  const isAdminOrHr = role === "admin" || role === "hr";
  const isAdmin = role === "admin";

  // Employee self-service state
  const [myPayrolls, setMyPayrolls] = useState([]);
  const [myLoading, setMyLoading] = useState(true);
  const [myError, setMyError] = useState(null);

  // Admin/HR periods & lines state
  const [periods, setPeriods] = useState([]);
  const [periodsLoading, setPeriodsLoading] = useState(true);
  const [periodsError, setPeriodsError] = useState(null);

  const [lines, setLines] = useState([]);
  const [linesLoading, setLinesLoading] = useState(true);
  const [linesError, setLinesError] = useState(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");

  // Create draft period drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formState, setFormState] = useState(getDefaultPeriodFields);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);

  // Action feedback, ConfirmDialog delete & downloading
  const [busyPeriodId, setBusyPeriodId] = useState(null);
  const [periodActionMessage, setPeriodActionMessage] = useState(null);
  const [periodActionError, setPeriodActionError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState(null);

  const loadMyPayroll = useCallback(async () => {
    setMyLoading(true);
    setMyError(null);
    try {
      const response = await api.get("/payroll/me/");
      setMyPayrolls(unwrapRows(response.data));
    } catch (err) {
      setMyError(extractApiError(err, "Unable to load your payroll history."));
    } finally {
      setMyLoading(false);
    }
  }, []);

  const loadPeriods = useCallback(async () => {
    setPeriodsLoading(true);
    setPeriodsError(null);
    try {
      const response = await api.get("/payroll/periods/");
      setPeriods(unwrapRows(response.data));
    } catch (err) {
      setPeriodsError(extractApiError(err, "Unable to load payroll periods."));
    } finally {
      setPeriodsLoading(false);
    }
  }, []);

  const loadLines = useCallback(async (periodId) => {
    setLinesLoading(true);
    setLinesError(null);
    try {
      const params = periodId ? { period: periodId } : {};
      const response = await api.get("/payroll/", { params });
      setLines(unwrapRows(response.data));
    } catch (err) {
      setLinesError(extractApiError(err, "Unable to load payroll lines."));
    } finally {
      setLinesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdminOrHr) {
      loadPeriods();
    } else {
      loadMyPayroll();
    }
  }, [isAdminOrHr, loadPeriods, loadMyPayroll]);

  useEffect(() => {
    if (isAdminOrHr) {
      loadLines(selectedPeriodId);
    }
  }, [isAdminOrHr, selectedPeriodId, loadLines]);

  async function handleDownloadPayslip(payrollId) {
    setDownloadingId(payrollId);
    setDownloadError(null);
    try {
      await downloadBlob(`/payroll/${payrollId}/slip/`, `payslip-${payrollId}.pdf`);
      toast.success(`Downloaded payslip-${payrollId}.pdf.`);
    } catch (err) {
      const msg = extractApiError(err, "Unable to download payslip PDF.");
      setDownloadError(msg);
      toast.error(msg);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleCreatePeriod(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    setPeriodActionMessage(null);
    try {
      await api.post("/payroll/periods/", {
        month: Number(formState.month),
        year: Number(formState.year),
        start_date: formState.start_date,
        end_date: formState.end_date,
      });
      setPeriodActionMessage("Draft payroll period created.");
      toast.success("Draft payroll period created.");
      setDrawerOpen(false);
      await loadPeriods();
    } catch (err) {
      setFormError(extractApiError(err, "Unable to create payroll period."));
    } finally {
      setCreating(false);
    }
  }

  async function handlePeriodAction(period, action, successText) {
    setBusyPeriodId(period.id);
    setPeriodActionError(null);
    setPeriodActionMessage(null);
    try {
      await api.post(`/payroll/periods/${period.id}/${action}/`);
      setPeriodActionMessage(successText);
      toast.success(successText);
      await Promise.all([loadPeriods(), loadLines(selectedPeriodId)]);
    } catch (err) {
      const msg = extractApiError(err, `Unable to ${action.replace("-", " ")} payroll period.`);
      setPeriodActionError(msg);
      toast.error(msg);
    } finally {
      setBusyPeriodId(null);
    }
  }

  async function handleConfirmDeletePeriod() {
    if (!deleteTarget) return;
    setDeleting(true);
    setPeriodActionError(null);
    setPeriodActionMessage(null);
    const label = formatPeriodMonth(deleteTarget.year, deleteTarget.month);
    try {
      await api.delete(`/payroll/periods/${deleteTarget.id}/`);
      if (String(selectedPeriodId) === String(deleteTarget.id)) {
        setSelectedPeriodId("");
      }
      const msg = `Deleted draft period ${label}.`;
      setPeriodActionMessage(msg);
      toast.success(msg);
      setDeleteTarget(null);
      await Promise.all([loadPeriods(), loadLines(selectedPeriodId)]);
    } catch (err) {
      const msg = extractApiError(err, "Unable to delete payroll period.");
      setPeriodActionError(msg);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function handleRefreshAll() {
    if (isAdminOrHr) {
      loadPeriods();
      loadLines(selectedPeriodId);
    } else {
      loadMyPayroll();
    }
  }

  const selectedPeriod = periods.find((p) => String(p.id) === String(selectedPeriodId));

  return (
    <DashboardLayout
      title="Payroll"
      subtitle={
        isAdminOrHr
          ? "Manage payroll periods, generate batch runs, lock totals, and download payslips."
          : "View your finalized payroll history and download PDF payslips."
      }
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isAdminOrHr ? periodsLoading || linesLoading : myLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                (isAdminOrHr ? periodsLoading || linesLoading : myLoading) ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {isAdminOrHr && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Draft Period</span>
            </button>
          )}
        </div>
      }
    >
      {!isAdminOrHr ? (
        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex items-start gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                My Finalized Payroll History
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">Processed and paid salary statements.</p>
            </div>
          </div>

          {downloadError && (
            <div className="border-b border-zinc-100 px-5 py-3">
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadError}</span>
              </div>
            </div>
          )}

          <DataState
            loading={myLoading}
            error={myError}
            isEmpty={myPayrolls.length === 0}
            emptyTitle="No finalized payslips"
            emptyMessage="Your payslips will appear here once a payroll period is processed."
            onRetry={loadMyPayroll}
          >
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Gross Salary</th>
                  <th className="px-5 py-3">Deductions</th>
                  <th className="px-5 py-3">Net Salary</th>
                  <th className="px-5 py-3 text-right">Payslip</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {myPayrolls.map((row) => (
                  <tr
                    key={row.id}
                    className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                  >
                    <td className="flex items-center justify-between gap-3 py-0.5 font-semibold text-zinc-950 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Period
                      </span>
                      <span>
                        {row.period_label ?? formatPeriodMonth(row.period_year, row.period_month)}
                      </span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Status
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                          PERIOD_BADGE_CLASS[row.period_status] ??
                          "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                        }`}
                      >
                        {row.period_status}
                      </span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-700 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Gross
                      </span>
                      <span>${formatMoney(row.gross_salary)}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-700 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Deductions
                      </span>
                      <span>${formatMoney(row.total_deductions)}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-semibold text-teal-800 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Net Salary
                      </span>
                      <span>${formatMoney(row.net_salary)}</span>
                    </td>
                    <td className="flex items-center justify-end border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                      <button
                        type="button"
                        disabled={downloadingId === row.id}
                        onClick={() => handleDownloadPayslip(row.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-55"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{downloadingId === row.id ? "Downloading…" : "Download PDF"}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataState>
        </section>
      ) : (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    Payroll Periods
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Batch workflow: Draft → Processing → Processed → Paid.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadPeriods}
                disabled={periodsLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${periodsLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Reload Periods</span>
              </button>
            </div>

            {(periodActionError || periodActionMessage) && (
              <div className="border-b border-zinc-100 px-5 py-3">
                {periodActionError && (
                  <div
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{periodActionError}</span>
                  </div>
                )}
                {periodActionMessage && (
                  <div
                    className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800"
                    role="status"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{periodActionMessage}</span>
                  </div>
                )}
              </div>
            )}

            <DataState
              loading={periodsLoading}
              error={periodsError}
              isEmpty={periods.length === 0}
              emptyTitle="No payroll periods"
              emptyMessage="Click Create Draft Period to open a new payroll cycle."
              onRetry={loadPeriods}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Date Range</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Lines</th>
                    <th className="px-5 py-3">Processed By</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {periods.map((period) => {
                    const isBusy = busyPeriodId === period.id;
                    const label = formatPeriodMonth(period.year, period.month);
                    const isSelected = String(selectedPeriodId) === String(period.id);

                    return (
                      <tr
                        key={period.id}
                        className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                      >
                        <td className="flex items-center justify-between gap-3 py-0.5 font-semibold text-zinc-950 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Period
                          </span>
                          <span>{label}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-700 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Date Range
                          </span>
                          <span>
                            {period.start_date} → {period.end_date}
                          </span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Status
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                              PERIOD_BADGE_CLASS[period.status] ??
                              "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                            }`}
                          >
                            {period.status}
                          </span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-900 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Lines
                          </span>
                          <span>{period.payroll_count ?? 0}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Processed By
                          </span>
                          <span>{period.processed_by_email || "—"}</span>
                        </td>
                        <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {(period.status === "draft" || period.status === "processing") && (
                              <button
                                type="button"
                                disabled={isBusy || deleting}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "generate",
                                    `Generated payroll lines for ${label}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-55"
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                <span>{isBusy ? "Working…" : "Generate"}</span>
                              </button>
                            )}

                            {period.status === "processing" && (
                              <button
                                type="button"
                                disabled={isBusy || deleting}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "process",
                                    `Processed and locked ${label}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>{isBusy ? "Working…" : "Process & Lock"}</span>
                              </button>
                            )}

                            {period.status === "processed" && (
                              <button
                                type="button"
                                disabled={isBusy || deleting}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "mark-paid",
                                    `Marked ${label} as paid.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-55"
                              >
                                <span>{isBusy ? "Working…" : "Mark Paid"}</span>
                              </button>
                            )}

                            {period.status === "draft" && isAdmin && (
                              <button
                                type="button"
                                disabled={isBusy || deleting}
                                onClick={() => setDeleteTarget(period)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-55"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedPeriodId(String(period.id))}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                isSelected
                                  ? "border-teal-300 bg-teal-50 text-teal-800"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                              }`}
                            >
                              {isSelected ? "Viewing Lines" : "View Lines"}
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

          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Payroll Lines
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {selectedPeriod
                    ? `Filtered to ${formatPeriodMonth(selectedPeriod.year, selectedPeriod.month)}`
                    : "Showing computed payroll lines across all periods."}
                </p>
              </div>
              {selectedPeriodId && (
                <button
                  type="button"
                  onClick={() => setSelectedPeriodId("")}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Show All Periods
                </button>
              )}
            </div>

            {downloadError && (
              <div className="border-b border-zinc-100 px-5 py-3">
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{downloadError}</span>
                </div>
              </div>
            )}

            <DataState
              loading={linesLoading}
              error={linesError}
              isEmpty={lines.length === 0}
              emptyTitle="No payroll lines"
              emptyMessage={
                selectedPeriodId
                  ? "No payroll lines have been generated for this period yet."
                  : "Generate a payroll period to create employee payroll lines."
              }
              onRetry={() => loadLines(selectedPeriodId)}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Basic</th>
                    <th className="px-5 py-3">Gross</th>
                    <th className="px-5 py-3">Deductions</th>
                    <th className="px-5 py-3">Net Salary</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Payslip</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {lines.map((row) => (
                    <tr
                      key={row.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={row.employee_name} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-zinc-950">{row.employee_name}</div>
                            <div className="font-mono text-xs text-zinc-500">
                              {row.employee_code}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Period
                        </span>
                        <span>
                          {row.period_label ?? formatPeriodMonth(row.period_year, row.period_month)}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Basic
                        </span>
                        <span>${formatMoney(row.basic_salary)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Gross
                        </span>
                        <span>${formatMoney(row.gross_salary)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Deductions
                        </span>
                        <span>${formatMoney(row.total_deductions)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-semibold text-teal-800 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Net Salary
                        </span>
                        <span>${formatMoney(row.net_salary)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            PERIOD_BADGE_CLASS[row.period_status] ??
                            "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                          }`}
                        >
                          {row.period_status}
                        </span>
                      </td>
                      <td className="flex items-center justify-end border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        <button
                          type="button"
                          disabled={downloadingId === row.id}
                          onClick={() => handleDownloadPayslip(row.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{downloadingId === row.id ? "Downloading…" : "Payslip PDF"}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataState>
          </section>

          <SlideOverDrawer
            open={drawerOpen}
            onClose={() => {
              if (!creating) setDrawerOpen(false);
            }}
            title="Create Draft Payroll Period"
            subtitle="Open a new monthly payroll cycle before generating employee payroll lines."
          >
            <form className="space-y-4" onSubmit={handleCreatePeriod}>
              {formError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="period-month">
                    Month (1–12)
                  </label>
                  <input
                    id="period-month"
                    className="form-input font-mono"
                    type="number"
                    min={1}
                    max={12}
                    value={formState.month}
                    onChange={(e) => setFormState((prev) => ({ ...prev, month: e.target.value }))}
                    required
                    disabled={creating}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="period-year">
                    Year
                  </label>
                  <input
                    id="period-year"
                    className="form-input font-mono"
                    type="number"
                    min={1900}
                    max={9999}
                    value={formState.year}
                    onChange={(e) => setFormState((prev) => ({ ...prev, year: e.target.value }))}
                    required
                    disabled={creating}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="period-start-date"
                  >
                    Start Date
                  </label>
                  <input
                    id="period-start-date"
                    className="form-input"
                    type="date"
                    value={formState.start_date}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, start_date: e.target.value }))
                    }
                    required
                    disabled={creating}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="period-end-date"
                  >
                    End Date
                  </label>
                  <input
                    id="period-end-date"
                    className="form-input"
                    type="date"
                    value={formState.end_date}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, end_date: e.target.value }))
                    }
                    required
                    disabled={creating}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  disabled={creating}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                >
                  {creating ? "Creating…" : "Save Draft Period"}
                </button>
              </div>
            </form>
          </SlideOverDrawer>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            danger
            loading={deleting}
            title="Delete draft payroll period?"
            description={
              deleteTarget
                ? `This will permanently delete the draft payroll period for ${formatPeriodMonth(
                    deleteTarget.year,
                    deleteTarget.month,
                  )}.`
                : ""
            }
            confirmLabel="Confirm Delete"
            onClose={() => {
              if (!deleting) setDeleteTarget(null);
            }}
            onConfirm={handleConfirmDeletePeriod}
          />
        </div>
      )}
    </DashboardLayout>
  );
}
