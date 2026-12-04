import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { downloadBlob } from "../utils/download";

const PERIOD_BADGE_CLASS = {
  draft: "badge-neutral",
  processing: "badge-warning",
  processed: "badge-accent",
  paid: "badge-success",
};

function unwrapRows(data) {
  return Array.isArray(data) ? data : (data?.results ?? []);
}

function formatMoney(val) {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return val ?? "0.00";
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPeriodMonth(year, month) {
  if (!year || !month) return "—";
  const dt = new Date(year, month - 1, 1);
  if (Number.isNaN(dt.getTime())) return `${year}-${String(month).padStart(2, "0")}`;
  return dt.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function extractApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const firstKey = Object.keys(data)[0];
    const val = data[firstKey];
    if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
    if (typeof val === "string") return val;
  }
  return fallback;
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

  // Create draft period form state
  const [formState, setFormState] = useState(getDefaultPeriodFields);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  // Action feedback & downloading
  const [busyPeriodId, setBusyPeriodId] = useState(null);
  const [periodActionMessage, setPeriodActionMessage] = useState(null);
  const [periodActionError, setPeriodActionError] = useState(null);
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
    } catch (err) {
      setDownloadError(extractApiError(err, "Unable to download payslip PDF."));
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleCreatePeriod(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      await api.post("/payroll/periods/", {
        month: Number(formState.month),
        year: Number(formState.year),
        start_date: formState.start_date,
        end_date: formState.end_date,
      });
      setFormSuccess("Draft payroll period created.");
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
      if (action === "delete") {
        await api.delete(`/payroll/periods/${period.id}/`);
        if (String(selectedPeriodId) === String(period.id)) {
          setSelectedPeriodId("");
        }
      } else {
        await api.post(`/payroll/periods/${period.id}/${action}/`);
      }
      setPeriodActionMessage(successText);
      await Promise.all([loadPeriods(), loadLines(selectedPeriodId)]);
    } catch (err) {
      setPeriodActionError(
        extractApiError(err, `Unable to ${action.replace("-", " ")} payroll period.`)
      );
    } finally {
      setBusyPeriodId(null);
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
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefreshAll}
          disabled={isAdminOrHr ? periodsLoading || linesLoading : myLoading}
        >
          Refresh
        </button>
      }
    >
      {!isAdminOrHr ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">My Finalized Payroll History</h2>
              <p className="card-subtitle">Processed and paid salary statements.</p>
            </div>
          </div>

          {downloadError && (
            <div className="card-body" style={{ paddingBottom: 0 }}>
              <div className="alert alert-error" role="alert">
                {downloadError}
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
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Status</th>
                    <th>Gross Salary</th>
                    <th>Deductions</th>
                    <th>Net Salary</th>
                    <th>Payslip</th>
                  </tr>
                </thead>
                <tbody>
                  {myPayrolls.map((row) => (
                    <tr key={row.id}>
                      <td style={{ fontWeight: 600 }}>{row.period_label}</td>
                      <td>
                        <span
                          className={`badge ${PERIOD_BADGE_CLASS[row.period_status] ?? "badge-neutral"}`}
                        >
                          {row.period_status}
                        </span>
                      </td>
                      <td className="font-mono">${formatMoney(row.gross_salary)}</td>
                      <td className="font-mono">${formatMoney(row.total_deductions)}</td>
                      <td className="font-mono" style={{ fontWeight: 600 }}>
                        ${formatMoney(row.net_salary)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={downloadingId === row.id}
                          onClick={() => handleDownloadPayslip(row.id)}
                        >
                          {downloadingId === row.id ? "Downloading…" : "Download PDF"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataState>
        </section>
      ) : (
        <div className="dashboard-stack">
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Create Draft Payroll Period</h2>
                <p className="card-subtitle">
                  Open a new monthly payroll cycle before generating employee payroll lines.
                </p>
              </div>
            </div>
            <div className="card-body">
              <form className="form-stack" onSubmit={handleCreatePeriod}>
                {formError && (
                  <div className="alert alert-error" role="alert">
                    {formError}
                  </div>
                )}
                {formSuccess && (
                  <div className="alert alert-success" role="status">
                    {formSuccess}
                  </div>
                )}

                <div className="dashboard-split">
                  <div className="form-field">
                    <label className="form-label" htmlFor="period-month">
                      Month (1–12)
                    </label>
                    <input
                      id="period-month"
                      className="form-input"
                      type="number"
                      min={1}
                      max={12}
                      value={formState.month}
                      onChange={(e) => setFormState((prev) => ({ ...prev, month: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="period-year">
                      Year
                    </label>
                    <input
                      id="period-year"
                      className="form-input"
                      type="number"
                      min={1900}
                      max={9999}
                      value={formState.year}
                      onChange={(e) => setFormState((prev) => ({ ...prev, year: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="period-start-date">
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
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="period-end-date">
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
                    />
                  </div>
                </div>

                <div>
                  <button type="submit" className="btn btn-primary" disabled={creating}>
                    {creating ? "Creating…" : "Create Draft Period"}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Payroll Periods</h2>
                <p className="card-subtitle">
                  Batch workflow: Draft → Processing → Processed → Paid.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadPeriods}
                disabled={periodsLoading}
              >
                Reload Periods
              </button>
            </div>

            {(periodActionError || periodActionMessage) && (
              <div className="card-body" style={{ paddingBottom: 0 }}>
                {periodActionError && (
                  <div className="alert alert-error" role="alert">
                    {periodActionError}
                  </div>
                )}
                {periodActionMessage && (
                  <div className="alert alert-success" role="status">
                    {periodActionMessage}
                  </div>
                )}
              </div>
            )}

            <DataState
              loading={periodsLoading}
              error={periodsError}
              isEmpty={periods.length === 0}
              emptyTitle="No payroll periods"
              emptyMessage="Create a draft payroll period above to begin."
              onRetry={loadPeriods}
            >
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Date Range</th>
                      <th>Status</th>
                      <th>Lines</th>
                      <th>Processed By</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {periods.map((period) => {
                      const isBusy = busyPeriodId === period.id;
                      const label = formatPeriodMonth(period.year, period.month);
                      const isSelected = String(selectedPeriodId) === String(period.id);

                      return (
                        <tr key={period.id}>
                          <td style={{ fontWeight: 600 }}>{label}</td>
                          <td className="font-mono">
                            {period.start_date} → {period.end_date}
                          </td>
                          <td>
                            <span
                              className={`badge ${PERIOD_BADGE_CLASS[period.status] ?? "badge-neutral"}`}
                            >
                              {period.status}
                            </span>
                          </td>
                          <td className="font-mono">{period.payroll_count ?? 0}</td>
                          <td>{period.processed_by_email || "—"}</td>
                          <td>
                            <div className="btn-group">
                              {(period.status === "draft" || period.status === "processing") && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handlePeriodAction(
                                      period,
                                      "generate",
                                      `Generated payroll lines for ${label}.`
                                    )
                                  }
                                >
                                  {isBusy ? "Working…" : "Generate"}
                                </button>
                              )}

                              {period.status === "processing" && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handlePeriodAction(
                                      period,
                                      "process",
                                      `Processed and locked ${label}.`
                                    )
                                  }
                                >
                                  {isBusy ? "Working…" : "Process & Lock"}
                                </button>
                              )}

                              {period.status === "processed" && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handlePeriodAction(
                                      period,
                                      "mark-paid",
                                      `Marked ${label} as paid.`
                                    )
                                  }
                                >
                                  {isBusy ? "Working…" : "Mark Paid"}
                                </button>
                              )}

                              {period.status === "draft" && isAdmin && (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handlePeriodAction(
                                      period,
                                      "delete",
                                      `Deleted draft period ${label}.`
                                    )
                                  }
                                >
                                  Delete
                                </button>
                              )}

                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setSelectedPeriodId(String(period.id))}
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
              </div>
            </DataState>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Payroll Lines</h2>
                <p className="card-subtitle">
                  {selectedPeriod
                    ? `Filtered to ${formatPeriodMonth(selectedPeriod.year, selectedPeriod.month)}`
                    : "Showing payroll lines across all periods."}
                </p>
              </div>
              <div className="btn-group">
                {selectedPeriodId && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedPeriodId("")}
                  >
                    Show All Periods
                  </button>
                )}
              </div>
            </div>

            {downloadError && (
              <div className="card-body" style={{ paddingBottom: 0 }}>
                <div className="alert alert-error" role="alert">
                  {downloadError}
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
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Employee</th>
                      <th>Period</th>
                      <th>Basic Salary</th>
                      <th>Gross Salary</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Status</th>
                      <th>Payslip</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((row) => (
                      <tr key={row.id}>
                        <td className="font-mono">{row.employee_code}</td>
                        <td style={{ fontWeight: 600 }}>{row.employee_name}</td>
                        <td>{row.period_label}</td>
                        <td className="font-mono">${formatMoney(row.basic_salary)}</td>
                        <td className="font-mono">${formatMoney(row.gross_salary)}</td>
                        <td className="font-mono">${formatMoney(row.total_deductions)}</td>
                        <td className="font-mono" style={{ fontWeight: 600 }}>
                          ${formatMoney(row.net_salary)}
                        </td>
                        <td>
                          <span
                            className={`badge ${PERIOD_BADGE_CLASS[row.period_status] ?? "badge-neutral"}`}
                          >
                            {row.period_status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={downloadingId === row.id}
                            onClick={() => handleDownloadPayslip(row.id)}
                          >
                            {downloadingId === row.id ? "Downloading…" : "Payslip PDF"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataState>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}
