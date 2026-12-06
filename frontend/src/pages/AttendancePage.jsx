import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

const ATTENDANCE_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "half_day", label: "Half day" },
  { value: "leave", label: "Leave" },
];

const STATUS_BADGE_CLASS = {
  present: "badge-success",
  absent: "badge-danger",
  half_day: "badge-warning",
  leave: "badge-accent",
};

const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

function extractApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data) && typeof data[0] === "string") return data[0];
  if (typeof data === "object") {
    for (const value of Object.values(data)) {
      if (typeof value === "string") return value;
      if (Array.isArray(value) && typeof value[0] === "string") return value[0];
    }
  }
  return fallback;
}

function formatTime(timeStr) {
  if (!timeStr) return "—";
  return String(timeStr).slice(0, 8);
}

function formatStatusLabel(status) {
  if (!status) return "—";
  return String(status).replace("_", " ");
}

function getTodayIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function AttendancePage() {
  const { role } = useAuth();
  const isAdminOrHr = role === "admin" || role === "hr";

  // Shared filter state for daily records (both Employee /me/ and Admin/HR /)
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Employee self-service state
  const [locationInput, setLocationInput] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [todayRecord, setTodayRecord] = useState(null);

  // Admin/HR mode & monthly report state
  const [viewMode, setViewMode] = useState("daily"); // "daily" | "monthly"
  const now = new Date();
  const [reportMonth, setReportMonth] = useState(now.getMonth() + 1);
  const [reportYear, setReportYear] = useState(now.getFullYear());

  // Table data state
  const [records, setRecords] = useState([]);
  const [monthlyRows, setMonthlyRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadTodayRecord = useCallback(async () => {
    if (isAdminOrHr) return;
    const today = getTodayIso();
    try {
      const response = await api.get("/attendance/me/", {
        params: { date_from: today, date_to: today },
      });
      const rows = Array.isArray(response.data) ? response.data : (response.data?.results ?? []);
      setTodayRecord(rows[0] ?? null);
    } catch {
      // Non-fatal; main table DataState surfaces any permission/profile error
    }
  }, [isAdminOrHr]);

  const loadDailyRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (statusFilter) params.status = statusFilter;

      const endpoint = isAdminOrHr ? "/attendance/" : "/attendance/me/";
      const response = await api.get(endpoint, { params });
      const rows = Array.isArray(response.data) ? response.data : (response.data?.results ?? []);
      setRecords(rows);
    } catch (err) {
      setError(extractApiError(err, "Unable to load attendance records."));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, isAdminOrHr, statusFilter]);

  const loadMonthlyReport = useCallback(async () => {
    if (!isAdminOrHr) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.get("/attendance/report/monthly/", {
        params: { month: reportMonth, year: reportYear },
      });
      const rows = Array.isArray(response.data?.results) ? response.data.results : [];
      setMonthlyRows(rows);
    } catch (err) {
      setError(extractApiError(err, "Unable to load monthly attendance summary."));
    } finally {
      setLoading(false);
    }
  }, [isAdminOrHr, reportMonth, reportYear]);

  useEffect(() => {
    if (isAdminOrHr && viewMode === "monthly") {
      loadMonthlyReport();
    } else {
      loadDailyRecords();
    }
  }, [isAdminOrHr, loadDailyRecords, loadMonthlyReport, viewMode]);

  useEffect(() => {
    if (!isAdminOrHr) {
      loadTodayRecord();
    }
  }, [isAdminOrHr, loadTodayRecord]);

  async function handleCheckAction(endpoint, successText) {
    setActionBusy(true);
    setActionMessage(null);
    setActionError(null);
    try {
      const trimmedLocation = locationInput.trim();
      const payload = trimmedLocation ? { location: trimmedLocation } : {};
      const response = await api.post(`/attendance/${endpoint}/`, payload);
      setTodayRecord(response.data);
      setActionMessage(successText);
      await loadDailyRecords();
    } catch (err) {
      setActionError(extractApiError(err, "Unable to update attendance."));
    } finally {
      setActionBusy(false);
    }
  }

  function handleResetFilters() {
    setDateFrom("");
    setDateTo("");
    setStatusFilter("");
  }

  function handleRefresh() {
    if (isAdminOrHr && viewMode === "monthly") {
      loadMonthlyReport();
    } else {
      loadDailyRecords();
      if (!isAdminOrHr) {
        loadTodayRecord();
      }
    }
  }

  const hasFilters = Boolean(dateFrom || dateTo || statusFilter);
  const checkedInToday = Boolean(todayRecord?.check_in);
  const checkedOutToday = Boolean(todayRecord?.check_out);

  return (
    <DashboardLayout
      title="Attendance"
      subtitle={
        isAdminOrHr
          ? "Review daily attendance logs and monthly per-employee summaries."
          : "Record your daily check-in/check-out and review your attendance history."
      }
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={loading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        {!isAdminOrHr && (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Today&apos;s Check-In &amp; Check-Out</h2>
                <p className="card-subtitle">
                  {checkedOutToday
                    ? `Checked in at ${formatTime(todayRecord.check_in)} · Checked out at ${formatTime(todayRecord.check_out)}`
                    : checkedInToday
                      ? `Checked in at ${formatTime(todayRecord.check_in)} — remember to check out when your shift ends.`
                      : "You have not checked in yet today."}
                </p>
              </div>
              {todayRecord?.status && (
                <span
                  className={`badge ${STATUS_BADGE_CLASS[todayRecord.status] ?? "badge-neutral"}`}
                >
                  {formatStatusLabel(todayRecord.status)}
                </span>
              )}
            </div>

            <div className="card-body">
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  gap: 14,
                  justifyContent: "space-between",
                }}
              >
                <div className="form-field" style={{ flex: "1 1 260px", maxWidth: 380 }}>
                  <label className="form-label" htmlFor="attendance-location">
                    Location (optional)
                  </label>
                  <input
                    id="attendance-location"
                    type="text"
                    className="form-input"
                    placeholder="e.g. HQ Office or Remote"
                    maxLength={255}
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    disabled={actionBusy}
                  />
                </div>

                <div className="btn-group">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={actionBusy || checkedInToday}
                    onClick={() => handleCheckAction("check-in", "Checked in for today.")}
                  >
                    {actionBusy && !checkedInToday ? "Checking in…" : "Check In"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionBusy || !checkedInToday || checkedOutToday}
                    onClick={() => handleCheckAction("check-out", "Checked out for today.")}
                  >
                    {actionBusy && checkedInToday && !checkedOutToday
                      ? "Checking out…"
                      : "Check Out"}
                  </button>
                </div>
              </div>

              {actionMessage && (
                <div className="alert alert-success" role="status" style={{ marginTop: 14 }}>
                  {actionMessage}
                </div>
              )}
              {actionError && (
                <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
                  {actionError}
                </div>
              )}
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                {isAdminOrHr
                  ? viewMode === "monthly"
                    ? "Monthly Attendance Summary"
                    : "Daily Attendance Records"
                  : "My Attendance History"}
              </h2>
              <p className="card-subtitle">
                {isAdminOrHr
                  ? viewMode === "monthly"
                    ? "Aggregated attendance counts and hours by employee."
                    : "Organization-wide daily attendance records."
                  : "Filter your recorded attendance by date range or status."}
              </p>
            </div>

            {isAdminOrHr && (
              <div className="btn-group" role="group" aria-label="Attendance view mode">
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === "daily" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setViewMode("daily")}
                >
                  Daily Records
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${viewMode === "monthly" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setViewMode("monthly")}
                >
                  Monthly Summary
                </button>
              </div>
            )}
          </div>

          <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
            {isAdminOrHr && viewMode === "monthly" ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
                <div className="form-field" style={{ minWidth: 180 }}>
                  <label className="form-label" htmlFor="report-month">
                    Month
                  </label>
                  <select
                    id="report-month"
                    className="form-input"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(Number(e.target.value))}
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field" style={{ width: 130 }}>
                  <label className="form-label" htmlFor="report-year">
                    Year
                  </label>
                  <input
                    id="report-year"
                    type="number"
                    className="form-input font-mono"
                    min={2000}
                    max={2100}
                    value={reportYear}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) setReportYear(val);
                    }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
                <div className="form-field" style={{ minWidth: 160 }}>
                  <label className="form-label" htmlFor="att-date-from">
                    From date
                  </label>
                  <input
                    id="att-date-from"
                    type="date"
                    className="form-input"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                </div>

                <div className="form-field" style={{ minWidth: 160 }}>
                  <label className="form-label" htmlFor="att-date-to">
                    To date
                  </label>
                  <input
                    id="att-date-to"
                    type="date"
                    className="form-input"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </div>

                <div className="form-field" style={{ minWidth: 160 }}>
                  <label className="form-label" htmlFor="att-status-filter">
                    Status
                  </label>
                  <select
                    id="att-status-filter"
                    className="form-input"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    {ATTENDANCE_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value || "all"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {hasFilters && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleResetFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>

          {isAdminOrHr && viewMode === "monthly" ? (
            <DataState
              loading={loading}
              error={error}
              isEmpty={monthlyRows.length === 0}
              emptyTitle="No monthly data"
              emptyMessage="No attendance records were found for the selected month and year."
              onRetry={loadMonthlyReport}
            >
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Employee</th>
                      <th>Present</th>
                      <th>Absent</th>
                      <th>Half Day</th>
                      <th>Leave</th>
                      <th>Working Hours</th>
                      <th>Overtime</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyRows.map((row) => {
                      const code = row.employee_code ?? row.employee__employee_code;
                      const name = row.employee_name ?? row.employee__name;
                      return (
                        <tr key={row.employee_id ?? code}>
                          <td className="font-mono">{code}</td>
                          <td>{name}</td>
                          <td className="font-mono">{row.days_present ?? 0}</td>
                          <td className="font-mono">{row.days_absent ?? 0}</td>
                          <td className="font-mono">{row.days_half_day ?? 0}</td>
                          <td className="font-mono">{row.days_leave ?? 0}</td>
                          <td className="font-mono">{row.total_working_hours ?? "0.00"}</td>
                          <td className="font-mono">{row.total_overtime ?? "0.00"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </DataState>
          ) : (
            <DataState
              loading={loading}
              error={error}
              isEmpty={records.length === 0}
              emptyTitle="No attendance records"
              emptyMessage={
                hasFilters
                  ? "Try adjusting or clearing your filters."
                  : "No attendance records have been logged yet."
              }
              onRetry={loadDailyRecords}
            >
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      {isAdminOrHr && <th>Code</th>}
                      {isAdminOrHr && <th>Employee</th>}
                      {isAdminOrHr && <th>Department</th>}
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Working Hours</th>
                      <th>Overtime</th>
                      <th>Status</th>
                      {!isAdminOrHr && <th>Location</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((row) => (
                      <tr key={row.id}>
                        <td className="font-mono">{row.date}</td>
                        {isAdminOrHr && <td className="font-mono">{row.employee_code}</td>}
                        {isAdminOrHr && <td>{row.employee_name}</td>}
                        {isAdminOrHr && <td>{row.department_name || "—"}</td>}
                        <td className="font-mono">{formatTime(row.check_in)}</td>
                        <td className="font-mono">{formatTime(row.check_out)}</td>
                        <td className="font-mono">{row.working_hours ?? "0.00"}</td>
                        <td className="font-mono">{row.overtime ?? "0.00"}</td>
                        <td>
                          <span
                            className={`badge ${STATUS_BADGE_CLASS[row.status] ?? "badge-neutral"}`}
                          >
                            {formatStatusLabel(row.status)}
                          </span>
                        </td>
                        {!isAdminOrHr && <td>{row.location || "—"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataState>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
