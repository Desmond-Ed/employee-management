import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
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
import PayslipPreviewPane from "../components/PayslipPreviewPane";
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
  draft: "bg-slate-100 text-slate-700 ring-slate-200/70",
  processing: "bg-amber-50 text-amber-700 ring-amber-200/70",
  processed: "bg-indigo-50 text-indigo-700 ring-indigo-200/70",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
};

const STEPPER_STEPS = [
  { step: 1, title: "1. Attendance & Overtime", subtitle: "Draft period ready to generate" },
  { step: 2, title: "2. Review Net Salaries", subtitle: "Inspect computed totals & flags" },
  { step: 3, title: "3. Finalize & Generate PDFs", subtitle: "Locked & ready for payout" },
];

function getStepForStatus(status) {
  if (status === "draft") return 1;
  if (status === "processing") return 2;
  if (status === "processed" || status === "paid") return 3;
  return 1;
}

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
  const [flagFilter, setFlagFilter] = useState("all"); // "all" | "flagged"
  const [previewRow, setPreviewRow] = useState(null);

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
      const rows = unwrapRows(response.data);
      setMyPayrolls(rows);
      setPreviewRow((prev) => prev || rows[0] || null);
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
      const rows = unwrapRows(response.data);
      setLines(rows);
      setPreviewRow((prev) => {
        if (prev && rows.some((r) => r.id === prev.id)) return prev;
        return rows[0] || null;
      });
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

  function handleRefresh() {
    if (isAdminOrHr) {
      loadPeriods();
      loadLines(selectedPeriodId);
    } else {
      loadMyPayroll();
    }
  }

  const activePeriod =
    periods.find((p) => String(p.id) === String(selectedPeriodId)) ?? periods[0] ?? null;
  const activeStep = getStepForStatus(activePeriod?.status);
  const flaggedCount = lines.filter((r) => Boolean(r.is_flagged)).length;
  const visibleLines = flagFilter === "flagged" ? lines.filter((r) => Boolean(r.is_flagged)) : lines;

  function handleNextPreviewEmployee() {
    if (visibleLines.length <= 1 || !previewRow) return;
    const idx = visibleLines.findIndex((r) => r.id === previewRow.id);
    const nextRow = visibleLines[(idx + 1) % visibleLines.length];
    setPreviewRow(nextRow);
  }

  return (
    <DashboardLayout
      title="Payroll"
      subtitle={
        isAdminOrHr
          ? "3-step batch runner, anomaly inspection, and live ReportLab PDF payslip preview."
          : "View your finalized payslips and preview or download PDF copies."
      }
      actions={
        <div className="flex items-center gap-2">
          {isAdminOrHr && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Draft Period</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isAdminOrHr ? periodsLoading || linesLoading : myLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                (isAdminOrHr ? periodsLoading || linesLoading : myLoading) ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      {!isAdminOrHr ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-7">
            <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">My Payslips</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Finalized payroll periods with computed gross, deductions, and net salary.
                </p>
              </div>
            </div>

            {downloadError && (
              <div className="border-b border-slate-100 px-5 py-3">
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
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
              emptyTitle="No finalized payslips yet"
              emptyMessage="Payslips appear once HR marks a payroll period as processed or paid."
              onRetry={loadMyPayroll}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Gross</th>
                    <th className="px-5 py-3">Deductions</th>
                    <th className="px-5 py-3">Net Pay</th>
                    <th className="px-5 py-3 text-right">Slip</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
                  {myPayrolls.map((row) => {
                    const selected = previewRow?.id === row.id;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setPreviewRow(row)}
                        className={`block cursor-pointer space-y-2 p-4 transition-colors md:table-row md:space-y-0 md:p-0 ${
                          selected
                            ? "border-l-2 border-indigo-600 bg-indigo-50/50"
                            : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="flex items-center justify-between gap-3 py-0.5 font-semibold text-slate-900 md:table-cell md:px-5 md:py-3.5">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Period
                          </span>
                          <span>
                            {row.period_label || formatPeriodMonth(row.period_year, row.period_month)}
                          </span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono tabular-nums text-slate-700 md:table-cell md:px-5 md:py-3.5">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Gross
                          </span>
                          <span>${formatMoney(row.gross_salary)}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono tabular-nums text-slate-600 md:table-cell md:px-5 md:py-3.5">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Deductions
                          </span>
                          <span>-${formatMoney(row.total_deductions)}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-semibold tabular-nums text-slate-900 md:table-cell md:px-5 md:py-3.5">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Net Pay
                          </span>
                          <span>${formatMoney(row.net_salary)}</span>
                        </td>
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center justify-end border-t border-slate-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3.5 md:text-right"
                        >
                          <button
                            type="button"
                            disabled={downloadingId === row.id}
                            onClick={() => handleDownloadPayslip(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{downloadingId === row.id ? "Downloading…" : "PDF"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataState>
          </section>

          <div className="xl:col-span-5">
            <PayslipPreviewPane
              payrollRow={previewRow}
              downloading={downloadingId === previewRow?.id}
              onDownload={handleDownloadPayslip}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {periodActionError && (
            <div
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              role="alert"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{periodActionError}</span>
            </div>
          )}
          {periodActionMessage && (
            <div
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              role="status"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{periodActionMessage}</span>
            </div>
          )}

          {/* 3-Step Horizontal Batch Stepper */}
          <section
            className="rounded-xl border border-slate-200 bg-white p-5"
            aria-label="Payroll batch stepper"
          >
            <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {STEPPER_STEPS.map((item) => {
                const completed = activePeriod && activeStep > item.step;
                const current = activePeriod && activeStep === item.step;
                return (
                  <li key={item.step} className="flex items-center gap-3">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold ${
                        completed
                          ? "bg-emerald-600 text-white"
                          : current
                            ? "bg-indigo-600 text-white ring-4 ring-indigo-100"
                            : "border border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      {completed ? <Check className="h-4 w-4" aria-hidden="true" /> : item.step}
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold ${
                          current
                            ? "text-indigo-700"
                            : completed
                              ? "text-emerald-700"
                              : "text-slate-500"
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{item.subtitle}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Payroll Periods Card */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                  Payroll Periods
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Batch progression: draft → processing → processed → paid.
                </p>
              </div>
              <select
                aria-label="Filter lines by period"
                className="form-input w-48"
                value={selectedPeriodId}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
              >
                <option value="">All periods</option>
                {periods.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {formatPeriodMonth(p.year, p.month)} ({p.status})
                  </option>
                ))}
              </select>
            </div>

            <DataState
              loading={periodsLoading}
              error={periodsError}
              isEmpty={periods.length === 0}
              emptyTitle="No payroll periods yet"
              emptyMessage="Click Create Draft Period to start a monthly payroll batch."
              onRetry={loadPeriods}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Window</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
                  {periods.map((period) => {
                    const busy = busyPeriodId === period.id;
                    return (
                      <tr
                        key={period.id}
                        className="block space-y-2 p-4 transition-colors hover:bg-slate-50/70 md:table-row md:space-y-0 md:p-0"
                      >
                        <td className="flex items-center justify-between gap-3 py-0.5 font-semibold text-slate-900 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Period
                          </span>
                          <span>{formatPeriodMonth(period.year, period.month)}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs tabular-nums text-slate-600 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Window
                          </span>
                          <span>
                            {period.start_date} → {period.end_date}
                          </span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                            Status
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                              PERIOD_BADGE_CLASS[period.status] ??
                              "bg-slate-100 text-slate-700 ring-slate-200/70"
                            }`}
                          >
                            {period.status}
                          </span>
                        </td>
                        <td className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {(period.status === "draft" || period.status === "processing") && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "generate",
                                    `Generated payroll rows for ${formatPeriodMonth(period.year, period.month)}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-55"
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                <span>{busy ? "Working…" : "Generate"}</span>
                              </button>
                            )}
                            {period.status === "processing" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "process",
                                    `Processed ${formatPeriodMonth(period.year, period.month)}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-55"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>Process</span>
                              </button>
                            )}
                            {period.status === "processed" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handlePeriodAction(
                                    period,
                                    "mark-paid",
                                    `Marked ${formatPeriodMonth(period.year, period.month)} as paid.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-55"
                              >
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                <span>Mark Paid</span>
                              </button>
                            )}
                            {isAdmin && period.status === "draft" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setDeleteTarget(period)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-55"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataState>
          </section>

          {/* Split-Screen: Payroll Ledger + Live ReportLab PDF Previewer */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                    Payroll Ledger
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Click any employee row to preview their live PDF payslip.
                  </p>
                </div>

                <div
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
                  role="group"
                  aria-label="Payroll anomaly filter"
                >
                  <button
                    type="button"
                    aria-pressed={flagFilter === "all"}
                    onClick={() => setFlagFilter("all")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      flagFilter === "all"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    All ({lines.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={flagFilter === "flagged"}
                    onClick={() => setFlagFilter("flagged")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      flagFilter === "flagged"
                        ? "bg-amber-50 text-amber-800 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Flagged ({flaggedCount})
                  </button>
                </div>
              </div>

              <DataState
                loading={linesLoading}
                error={linesError}
                isEmpty={visibleLines.length === 0}
                emptyTitle={
                  flagFilter === "flagged" ? "No flagged anomalies" : "No payroll lines found"
                }
                emptyMessage={
                  flagFilter === "flagged"
                    ? "All payroll rows in this view are within normal overtime thresholds."
                    : "Generate a payroll period to compute employee payroll rows."
                }
                onRetry={() => loadLines(selectedPeriodId)}
              >
                <table className="block w-full text-left text-[13px] md:table">
                  <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Gross</th>
                      <th className="px-4 py-3">Net Salary</th>
                      <th className="px-4 py-3">Flags / Status</th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
                    {visibleLines.map((row) => {
                      const selected = previewRow?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setPreviewRow(row)}
                          className={`block cursor-pointer space-y-2 p-4 transition-colors md:table-row md:space-y-0 md:p-0 ${
                            selected
                              ? "border-l-2 border-indigo-600 bg-indigo-50/50"
                              : "hover:bg-slate-50/70"
                          }`}
                        >
                          <td className="block pb-1 md:table-cell md:px-4 md:py-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={row.employee_name} size="sm" />
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-slate-900">
                                  {row.employee_name}
                                </div>
                                <div className="font-mono text-xs tabular-nums text-slate-500">
                                  {row.employee_code}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="flex items-center justify-between gap-3 py-0.5 font-mono tabular-nums text-slate-600 md:table-cell md:px-4 md:py-3">
                            <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Gross
                            </span>
                            <span>${formatMoney(row.gross_salary)}</span>
                          </td>
                          <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-semibold tabular-nums text-slate-900 md:table-cell md:px-4 md:py-3">
                            <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Net Salary
                            </span>
                            <span>${formatMoney(row.net_salary)}</span>
                          </td>
                          <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-4 md:py-3">
                            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Status
                            </span>
                            {row.is_flagged ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>{row.flag_reason || "Flagged"}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                                Verified
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </DataState>
            </section>

            <div className="xl:col-span-5">
              <PayslipPreviewPane
                payrollRow={previewRow}
                downloading={downloadingId === previewRow?.id}
                onDownload={handleDownloadPayslip}
                onNextEmployee={handleNextPreviewEmployee}
                hasNext={visibleLines.length > 1}
              />
            </div>
          </div>

          {/* Create Draft Period SlideOverDrawer */}
          <SlideOverDrawer
            open={drawerOpen}
            onClose={() => !creating && setDrawerOpen(false)}
            title="Create Draft Payroll Period"
            subtitle="Open a new monthly payroll batch before generating rows."
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  disabled={creating}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="create-period-form"
                  disabled={creating}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-55"
                >
                  {creating ? "Creating…" : "Save Draft Period"}
                </button>
              </>
            }
          >
            <form id="create-period-form" className="space-y-4" onSubmit={handleCreatePeriod}>
              {formError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="pp-month">
                    Month (1–12)
                  </label>
                  <input
                    id="pp-month"
                    type="number"
                    min="1"
                    max="12"
                    className="form-input font-mono"
                    value={formState.month}
                    onChange={(e) => setFormState((prev) => ({ ...prev, month: e.target.value }))}
                    required
                    disabled={creating}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="pp-year">
                    Year
                  </label>
                  <input
                    id="pp-year"
                    type="number"
                    min="2000"
                    max="2100"
                    className="form-input font-mono"
                    value={formState.year}
                    onChange={(e) => setFormState((prev) => ({ ...prev, year: e.target.value }))}
                    required
                    disabled={creating}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="pp-start">
                    Start Date
                  </label>
                  <input
                    id="pp-start"
                    type="date"
                    className="form-input font-mono"
                    value={formState.start_date}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, start_date: e.target.value }))
                    }
                    required
                    disabled={creating}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="pp-end">
                    End Date
                  </label>
                  <input
                    id="pp-end"
                    type="date"
                    className="form-input font-mono"
                    value={formState.end_date}
                    onChange={(e) => setFormState((prev) => ({ ...prev, end_date: e.target.value }))}
                    required
                    disabled={creating}
                  />
                </div>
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
                ? `This will permanently delete the draft period for ${formatPeriodMonth(deleteTarget.year, deleteTarget.month)}.`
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
