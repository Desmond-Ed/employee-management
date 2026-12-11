import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  X,
} from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, unwrapRows } from "../utils/apiHelpers";

const ATTENDANCE_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "half_day", label: "Half day" },
  { value: "leave", label: "Leave" },
];

const STATUS_BADGE_CLASS = {
  present: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  absent: "bg-red-50 text-red-700 ring-red-200/70",
  half_day: "bg-amber-50 text-amber-700 ring-amber-200/70",
  leave: "bg-teal-50 text-teal-700 ring-teal-200/70",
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

function formatElapsedDuration(checkInValue, nowMs) {
  if (!checkInValue) return "00h 00m";
  let started = new Date(checkInValue);
  if (Number.isNaN(started.getTime())) {
    const parts = String(checkInValue).split(":").map(Number);
    if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      started = new Date(nowMs);
      started.setHours(parts[0], parts[1], parts[2] || 0, 0);
    } else {
      return "00h 00m";
    }
  }
  const diffMins = Math.max(0, Math.floor((nowMs - started.getTime()) / 60000));
  const hours = String(Math.floor(diffMins / 60)).padStart(2, "0");
  const mins = String(diffMins % 60).padStart(2, "0");
  return `${hours}h ${mins}m`;
}

export default function AttendancePage() {
  const { role } = useAuth();
  const toast = useToast();
  const isAdminOrHr = role === "admin" || role === "hr";

  // Shared filter state for daily records
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Employee self-service state
  const [locationInput, setLocationInput] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [todayRecord, setTodayRecord] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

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
      const rows = unwrapRows(response.data);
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
      setRecords(unwrapRows(response.data));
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
      setMonthlyRows(unwrapRows(response.data));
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
      toast.success(successText);
      await loadDailyRecords();
    } catch (err) {
      const msg = extractApiError(err, "Unable to update attendance.");
      setActionError(msg);
      toast.error(msg);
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

  useEffect(() => {
    if (!checkedInToday || checkedOutToday) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [checkedInToday, checkedOutToday]);

  return (
    <DashboardLayout
      title="Attendance"
      subtitle={
        isAdminOrHr
          ? "Review daily attendance logs and monthly per-employee summaries."
          : "Record your daily check-in/check-out and review your attendance history."
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {!isAdminOrHr && (
            <div
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
              aria-label="Live attendance timer"
            >
              {checkedInToday && !checkedOutToday ? (
                <>
                  <span
                    className="h-2 w-2 animate-pulse rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  <span className="font-mono font-semibold tabular-nums text-emerald-700">
                    {formatElapsedDuration(todayRecord.check_in, nowMs)} Checked In
                  </span>
                </>
              ) : checkedOutToday ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-indigo-500" aria-hidden="true" />
                  <span className="text-slate-600">Completed Today</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
                  <span className="text-slate-500">Not Checked In</span>
                </>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {!isAdminOrHr && (
          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    Today&apos;s Check-In &amp; Check-Out
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {checkedOutToday
                      ? `Checked in at ${formatTime(todayRecord.check_in)} · Checked out at ${formatTime(todayRecord.check_out)}`
                      : checkedInToday
                        ? `Checked in at ${formatTime(todayRecord.check_in)} — remember to check out when your shift ends.`
                        : "You have not checked in yet today."}
                  </p>
                </div>
              </div>
              {todayRecord?.status && (
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                    STATUS_BADGE_CLASS[todayRecord.status] ??
                    "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                  }`}
                >
                  {formatStatusLabel(todayRecord.status)}
                </span>
              )}
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="w-full space-y-1 sm:max-w-sm">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="attendance-location"
                  >
                    Location (optional)
                  </label>
                  <div className="relative">
                    <MapPin
                      className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="attendance-location"
                      type="text"
                      className="form-input pl-8"
                      placeholder="e.g. HQ Office or Remote"
                      maxLength={255}
                      value={locationInput}
                      onChange={(e) => setLocationInput(e.target.value)}
                      disabled={actionBusy}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusy || checkedInToday}
                    onClick={() => handleCheckAction("check-in", "Checked in for today.")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{actionBusy && !checkedInToday ? "Checking in…" : "Check In"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy || !checkedInToday || checkedOutToday}
                    onClick={() => handleCheckAction("check-out", "Checked out for today.")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {actionBusy && checkedInToday && !checkedOutToday
                        ? "Checking out…"
                        : "Check Out"}
                    </span>
                  </button>
                </div>
              </div>

              {actionMessage && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800"
                  role="status"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{actionMessage}</span>
                </div>
              )}
              {actionError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-zinc-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                {isAdminOrHr
                  ? viewMode === "monthly"
                    ? "Monthly Attendance Summary"
                    : "Daily Attendance Records"
                  : "My Attendance History"}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {isAdminOrHr
                  ? viewMode === "monthly"
                    ? "Aggregated attendance counts and hours by employee."
                    : "Organization-wide daily attendance records."
                  : "Filter your recorded attendance by date range or status."}
              </p>
            </div>

            {isAdminOrHr && (
              <div
                className="inline-flex w-fit rounded-lg border border-zinc-200 bg-zinc-50 p-1"
                role="group"
                aria-label="Attendance view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("daily")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === "daily"
                      ? "bg-white text-zinc-950 shadow-xs"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Daily Records
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("monthly")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === "monthly"
                      ? "bg-white text-zinc-950 shadow-xs"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Monthly Summary
                </button>
              </div>
            )}
          </div>

          <div className="border-b border-zinc-200/80 bg-zinc-50/50 px-5 py-3.5">
            {isAdminOrHr && viewMode === "monthly" ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-600" htmlFor="report-month">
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

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-600" htmlFor="report-year">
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-600" htmlFor="att-date-from">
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

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-600" htmlFor="att-date-to">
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

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-600"
                    htmlFor="att-status-filter"
                  >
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
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear filters</span>
                    </button>
                  </div>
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
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Present</th>
                    <th className="px-5 py-3">Absent</th>
                    <th className="px-5 py-3">Half Day</th>
                    <th className="px-5 py-3">Leave</th>
                    <th className="px-5 py-3">Working Hours</th>
                    <th className="px-5 py-3">Overtime</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {monthlyRows.map((row) => {
                    const code = row.employee_code ?? row.employee__employee_code;
                    const name = row.employee_name ?? row.employee__name;
                    return (
                      <tr
                        key={row.employee_id ?? code}
                        className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                      >
                        <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-950">{name}</div>
                              <div className="font-mono text-xs text-zinc-500">{code}</div>
                            </div>
                          </div>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-900 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Present
                          </span>
                          <span>{row.days_present ?? row.present_days ?? 0}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Absent
                          </span>
                          <span>{row.days_absent ?? row.absent_days ?? 0}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Half Day
                          </span>
                          <span>{row.days_half_day ?? 0}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Leave
                          </span>
                          <span>{row.days_leave ?? 0}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Working Hours
                          </span>
                          <span>{row.total_working_hours ?? "0.00"}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-700 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Overtime
                          </span>
                          <span>{row.total_overtime ?? row.total_overtime_hours ?? "0.00"}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    {isAdminOrHr && <th className="px-5 py-3">Employee</th>}
                    {isAdminOrHr && <th className="px-5 py-3">Department</th>}
                    <th className="px-5 py-3">Check In</th>
                    <th className="px-5 py-3">Check Out</th>
                    <th className="px-5 py-3">Working Hours</th>
                    <th className="px-5 py-3">Overtime</th>
                    <th className="px-5 py-3">Status</th>
                    {!isAdminOrHr && <th className="px-5 py-3">Location</th>}
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {records.map((row) => (
                    <tr
                      key={row.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Date
                        </span>
                        <span>{row.date}</span>
                      </td>
                      {isAdminOrHr && (
                        <td className="block py-0.5 md:table-cell md:px-5 md:py-3">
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
                      )}
                      {isAdminOrHr && (
                        <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Department
                          </span>
                          <span>{row.department_name || "—"}</span>
                        </td>
                      )}
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Check In
                        </span>
                        <span>{formatTime(row.check_in)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Check Out
                        </span>
                        <span>{formatTime(row.check_out)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-900 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Working Hours
                        </span>
                        <span>{row.working_hours ?? "0.00"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Overtime
                        </span>
                        <span>{row.overtime ?? row.overtime_hours ?? "0.00"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_BADGE_CLASS[row.status] ??
                            "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                          }`}
                        >
                          {formatStatusLabel(row.status)}
                        </span>
                      </td>
                      {!isAdminOrHr && (
                        <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Location
                          </span>
                          <span>{row.location || "—"}</span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataState>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
