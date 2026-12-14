import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import DataState from "../components/DataState";
import TeamAvailabilityGantt from "../components/TeamAvailabilityGantt";
import Avatar from "../components/ui/Avatar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import ProgressRing from "../components/ui/ProgressRing";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";
import { clampPercent } from "../utils/formatters";

const EMPLOYEE_LEAVE_TYPES = [
  { value: "casual", label: "Casual" },
  { value: "sick", label: "Sick" },
  { value: "paid", label: "Paid" },
  { value: "unpaid", label: "Unpaid" },
];

const ALLOCATABLE_LEAVE_TYPES = [
  { value: "casual", label: "Casual" },
  { value: "sick", label: "Sick" },
  { value: "paid", label: "Paid" },
];

const LEAVE_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

const LEAVE_TYPE_FILTER_OPTIONS = [{ value: "", label: "All types" }, ...EMPLOYEE_LEAVE_TYPES];

const STATUS_BADGE_CLASS = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200/70",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200/70",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200/70",
};

const RING_COLORS = {
  paid: "text-indigo-600",
  sick: "text-amber-500",
  casual: "text-emerald-600",
  unpaid: "text-slate-500",
};

const RING_PILL_COLORS = {
  paid: "bg-indigo-50 text-indigo-700",
  sick: "bg-amber-50 text-amber-700",
  casual: "bg-emerald-50 text-emerald-700",
  unpaid: "bg-slate-100 text-slate-700",
};

export default function LeavesPage() {
  const { role } = useAuth();
  const toast = useToast();
  const isAdminOrHr = role === "admin" || role === "hr";

  // Employee: balances
  const [balances, setBalances] = useState([]);
  const [balancesLoading, setBalancesLoading] = useState(!isAdminOrHr);
  const [balancesError, setBalancesError] = useState(null);

  // Employee: apply for leave drawer
  const [applyDrawerOpen, setApplyDrawerOpen] = useState(false);
  const [applyType, setApplyType] = useState("casual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState(null);

  // Admin/HR: allocate leave balance drawer
  const [allocDrawerOpen, setAllocDrawerOpen] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(isAdminOrHr);
  const [employeesError, setEmployeesError] = useState(null);
  const [allocEmployee, setAllocEmployee] = useState("");
  const [allocType, setAllocType] = useState("casual");
  const [allocYear, setAllocYear] = useState(String(new Date().getFullYear()));
  const [allocDays, setAllocDays] = useState("12");
  const [allocBusy, setAllocBusy] = useState(false);
  const [allocError, setAllocError] = useState(null);

  // Admin/HR: filters & gantt refresh key
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [ganttRefreshKey, setGanttRefreshKey] = useState(0);

  // Leave list (Employee /me/ or Admin/HR /)
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState(null);

  // Row & inline status state + reject confirm
  const [actionId, setActionId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);

  const loadBalances = useCallback(async () => {
    if (isAdminOrHr) return;
    setBalancesLoading(true);
    setBalancesError(null);
    try {
      const response = await api.get("/leaves/balance/");
      setBalances(unwrapRows(response.data));
    } catch (err) {
      setBalancesError(extractApiError(err, "Unable to load leave balances."));
    } finally {
      setBalancesLoading(false);
    }
  }, [isAdminOrHr]);

  const loadEmployees = useCallback(async () => {
    if (!isAdminOrHr) return;
    setEmployeesLoading(true);
    setEmployeesError(null);
    try {
      const collected = await fetchAllPages("/employees/");
      setEmployees(collected);
      setAllocEmployee((prev) => prev || (collected[0] ? String(collected[0].id) : ""));
    } catch (err) {
      setEmployeesError(extractApiError(err, "Unable to load employees list."));
    } finally {
      setEmployeesLoading(false);
    }
  }, [isAdminOrHr]);

  const loadLeaves = useCallback(async () => {
    setLeavesLoading(true);
    setLeavesError(null);
    try {
      if (isAdminOrHr) {
        const params = {};
        if (statusFilter) params.status = statusFilter;
        if (typeFilter) params.leave_type = typeFilter;
        const response = await api.get("/leaves/", { params });
        setLeaves(unwrapRows(response.data));
      } else {
        const response = await api.get("/leaves/me/");
        setLeaves(unwrapRows(response.data));
      }
    } catch (err) {
      setLeavesError(extractApiError(err, "Unable to load leave requests."));
    } finally {
      setLeavesLoading(false);
    }
  }, [isAdminOrHr, statusFilter, typeFilter]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  useEffect(() => {
    if (isAdminOrHr) {
      loadEmployees();
    } else {
      loadBalances();
    }
  }, [isAdminOrHr, loadBalances, loadEmployees]);

  async function handleApplySubmit(event) {
    event.preventDefault();
    setApplyBusy(true);
    setApplyError(null);
    setActionMessage(null);
    try {
      await api.post("/leaves/", {
        leave_type: applyType,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      });
      setActionMessage("Leave request submitted.");
      toast.success("Leave request submitted.");
      setApplyDrawerOpen(false);
      setStartDate("");
      setEndDate("");
      setReason("");
      await Promise.all([loadLeaves(), loadBalances()]);
    } catch (err) {
      setApplyError(extractApiError(err, "Unable to submit leave request."));
    } finally {
      setApplyBusy(false);
    }
  }

  async function handleAllocateSubmit(event) {
    event.preventDefault();
    setAllocBusy(true);
    setAllocError(null);
    setActionMessage(null);
    try {
      await api.post("/leaves/allocate-balance/", {
        employee: Number(allocEmployee),
        leave_type: allocType,
        year: Number(allocYear),
        allocated_days: allocDays,
      });
      setActionMessage("Leave balance allocated successfully.");
      toast.success("Leave balance allocated successfully.");
      setAllocDrawerOpen(false);
    } catch (err) {
      setAllocError(extractApiError(err, "Unable to allocate leave balance."));
    } finally {
      setAllocBusy(false);
    }
  }

  async function handleRowAction(leaveId, actionPath, successText) {
    setActionId(leaveId);
    setActionMessage(null);
    setActionError(null);
    try {
      await api.patch(`/leaves/${leaveId}/${actionPath}/`);
      setActionMessage(successText);
      toast.success(successText);
      setRejectTarget(null);
      if (isAdminOrHr) {
        setGanttRefreshKey((k) => k + 1);
      }
      await Promise.all([loadLeaves(), loadBalances()]);
    } catch (err) {
      const msg = extractApiError(err, "Unable to update leave request.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setActionId(null);
    }
  }

  function handleRefresh() {
    loadLeaves();
    if (isAdminOrHr) {
      loadEmployees();
      setGanttRefreshKey((k) => k + 1);
    } else {
      loadBalances();
    }
  }

  const hasFilters = Boolean(statusFilter || typeFilter);
  const pendingLeaves = leaves.filter((lv) => lv.status === "pending");

  return (
    <DashboardLayout
      title="Leaves & Time Off"
      subtitle={
        isAdminOrHr
          ? "Team availability timeline, pending approvals, and leave balance allocations."
          : "Track your remaining leave rings, request time off, and monitor approval status."
      }
      actions={
        <div className="flex items-center gap-2">
          {isAdminOrHr ? (
            <button
              type="button"
              onClick={() => {
                setAllocError(null);
                setAllocDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Allocate Balance</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setApplyError(null);
                setApplyDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Apply for Leave</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={leavesLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${leavesLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {actionError && (
          <div
            className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            role="alert"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}
        {actionMessage && (
          <div
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Employee Circular ProgressRing Balance Cards */}
        {!isAdminOrHr && (
          <DataState
            loading={balancesLoading}
            error={balancesError}
            isEmpty={balances.length === 0}
            emptyTitle="No leave balances allocated"
            emptyMessage="HR will allocate your annual casual, sick, and paid leave balances."
            onRetry={loadBalances}
          >
            <section
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              aria-label="Leave balances"
            >
              {balances.map((bal) => {
                const total = Number(bal.allocated_days ?? bal.total_days ?? 0);
                const used = Number(bal.used_days ?? 0);
                const remaining = Number(bal.remaining_days ?? Math.max(0, total - used));
                const remainingPct = clampPercent(remaining, total);
                return (
                  <article
                    key={`${bal.leave_type}-${bal.year}`}
                    className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <ProgressRing
                      value={remaining}
                      max={total}
                      size={68}
                      strokeWidth={6}
                      colorClass={RING_COLORS[bal.leave_type] ?? "text-indigo-600"}
                      label={`${bal.leave_type} leave remaining`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold capitalize text-slate-900">
                          {bal.leave_type} Leave
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                            RING_PILL_COLORS[bal.leave_type] ?? "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {remainingPct}%
                        </span>
                      </div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
                        <span>{bal.remaining_days}</span>{" "}
                        <span className="font-sans text-xs font-normal text-slate-500">
                          days remaining
                        </span>
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-500">
                        {used} used · {total} allocated ({bal.year})
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          </DataState>
        )}

        {/* HR/Admin 2-Column Split: Team Availability Gantt + Pending Leave Requests */}
        {isAdminOrHr && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <TeamAvailabilityGantt refreshKey={ganttRefreshKey} />
            </div>

            <section className="flex flex-col rounded-xl border border-slate-200 bg-white xl:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                    Pending Queue
                  </h2>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-200">
                    {pendingLeaves.length}
                  </span>
                </div>
              </div>

              <div className="flex-1 divide-y divide-slate-100">
                {pendingLeaves.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-slate-500">
                    All pending leave requests have been reviewed.
                  </div>
                ) : (
                  pendingLeaves.slice(0, 5).map((lv) => {
                    const busy = actionId === lv.id;
                    const daysCount = lv.days_requested ?? lv.days ?? "-";
                    return (
                      <div key={lv.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar name={lv.employee_name} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-900">
                                {lv.employee_name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                <span className="capitalize">{lv.leave_type}</span> ·{" "}
                                <span className="font-mono tabular-nums">
                                  {lv.start_date} → {lv.end_date} ({daysCount}d)
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                            Pending
                          </span>
                        </div>
                        {lv.reason && (
                          <p className="line-clamp-2 text-xs text-slate-600">{lv.reason}</p>
                        )}
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={actionId !== null}
                            onClick={() => setRejectTarget(lv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-55"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            <span>Reject</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionId !== null}
                            onClick={() =>
                              handleRowAction(lv.id, "approve", "Leave request approved.")
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-55"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>{busy ? "Working…" : "Approve"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* Full Leave Requests / My Leave History Table */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                  {isAdminOrHr ? "Leave Requests" : "My Leave History"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isAdminOrHr
                    ? "Filter and manage all employee leave requests."
                    : "Pending requests can be cancelled prior to review."}
                </p>
              </div>
            </div>

            {isAdminOrHr && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by status"
                  className="form-input w-36"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  {LEAVE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by leave type"
                  className="form-input w-32"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  {LEAVE_TYPE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("");
                      setTypeFilter("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <DataState
            loading={leavesLoading}
            error={leavesError}
            isEmpty={leaves.length === 0}
            emptyTitle="No leave requests found"
            emptyMessage={
              hasFilters
                ? "No leave requests match the selected filters."
                : isAdminOrHr
                  ? "No employee leave applications have been submitted yet."
                  : "Click Apply for Leave to submit your first request."
            }
            emptyAction={
              hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter("");
                    setTypeFilter("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              ) : !isAdminOrHr ? (
                <button
                  type="button"
                  onClick={() => setApplyDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Apply for Leave</span>
                </button>
              ) : null
            }
            onRetry={loadLeaves}
          >
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
                <tr>
                  {isAdminOrHr && <th scope="col" className="px-5 py-3">Employee</th>}
                  <th scope="col" className="px-5 py-3">Type</th>
                  <th scope="col" className="px-5 py-3">Dates</th>
                  <th scope="col" className="px-5 py-3">Days</th>
                  <th scope="col" className="px-5 py-3">Reason</th>
                  <th scope="col" className="px-5 py-3">Status</th>
                  <th scope="col" className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
                {leaves.map((lv) => {
                  const busy = actionId === lv.id;
                  const daysCount = lv.days_requested ?? lv.days ?? "-";
                  return (
                    <tr
                      key={lv.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-slate-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      {isAdminOrHr && (
                        <td className="block pb-1 md:table-cell md:px-5 md:py-3.5">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={lv.employee_name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">{lv.employee_name}</div>
                              <div className="text-xs text-slate-500">
                                {lv.department_name || "Unassigned"}
                              </div>
                            </div>
                          </div>
                        </td>
                      )}
                      <td className="flex items-center justify-between gap-3 py-0.5 capitalize text-slate-800 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Type
                        </span>
                        <span className="font-medium">{lv.leave_type}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs tabular-nums text-slate-700 md:table-cell md:px-5 md:py-3.5">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Dates
                        </span>
                        <span>
                          {lv.start_date} → {lv.end_date}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono tabular-nums text-slate-900 md:table-cell md:px-5 md:py-3.5">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Days
                        </span>
                        <span>{daysCount}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-slate-600 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Reason
                        </span>
                        <span className="truncate">{lv.reason || "-"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_BADGE_CLASS[lv.status] ??
                            "bg-slate-100 text-slate-700 ring-slate-200/70"
                          }`}
                        >
                          {lv.status}
                        </span>
                      </td>
                      <td className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3.5 md:text-right">
                        {lv.status === "pending" ? (
                          isAdminOrHr ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actionId !== null}
                                onClick={() =>
                                  handleRowAction(lv.id, "approve", "Leave request approved.")
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-55"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{busy ? "Working…" : "Approve"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionId !== null}
                                onClick={() => setRejectTarget(lv)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-55"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={actionId !== null}
                              onClick={() =>
                                handleRowAction(lv.id, "cancel", "Leave request cancelled.")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
                            >
                              {busy ? "Cancelling…" : "Cancel"}
                            </button>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>

        {/* Employee: Apply for Leave SlideOverDrawer */}
        {!isAdminOrHr && (
          <SlideOverDrawer
            open={applyDrawerOpen}
            onClose={() => !applyBusy && setApplyDrawerOpen(false)}
            title="Apply for Leave"
            subtitle="Submit a new time-off request for HR review."
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setApplyDrawerOpen(false)}
                  disabled={applyBusy}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="apply-leave-form"
                  disabled={applyBusy}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-55"
                >
                  {applyBusy ? "Submitting…" : "Submit Request"}
                </button>
              </>
            }
          >
            <form id="apply-leave-form" className="space-y-4" onSubmit={handleApplySubmit}>
              {applyError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{applyError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="leave-type">
                  Leave Type
                </label>
                <select
                  id="leave-type"
                  className="form-input"
                  value={applyType}
                  onChange={(e) => setApplyType(e.target.value)}
                  disabled={applyBusy}
                >
                  {EMPLOYEE_LEAVE_TYPES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="leave-start">
                    Start Date
                  </label>
                  <input
                    id="leave-start"
                    type="date"
                    className="form-input font-mono"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    disabled={applyBusy}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="leave-end">
                    End Date
                  </label>
                  <input
                    id="leave-end"
                    type="date"
                    className="form-input font-mono"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    disabled={applyBusy}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="leave-reason">
                  Reason
                </label>
                <textarea
                  id="leave-reason"
                  rows={3}
                  className="form-input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional note for your manager…"
                  disabled={applyBusy}
                />
              </div>
            </form>
          </SlideOverDrawer>
        )}

        {/* Admin/HR: Allocate Balance SlideOverDrawer */}
        {isAdminOrHr && (
          <SlideOverDrawer
            open={allocDrawerOpen}
            onClose={() => !allocBusy && setAllocDrawerOpen(false)}
            title="Allocate Leave Balance"
            subtitle="Assign annual leave days to an employee."
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setAllocDrawerOpen(false)}
                  disabled={allocBusy}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="allocate-balance-form"
                  disabled={allocBusy || employeesLoading || !allocEmployee}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-55"
                >
                  {allocBusy ? "Saving…" : "Save Allocation"}
                </button>
              </>
            }
          >
            <form id="allocate-balance-form" className="space-y-4" onSubmit={handleAllocateSubmit}>
              {(allocError || employeesError) && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{allocError || employeesError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="alloc-emp">
                  Employee
                </label>
                <select
                  id="alloc-emp"
                  className="form-input"
                  value={allocEmployee}
                  onChange={(e) => setAllocEmployee(e.target.value)}
                  disabled={allocBusy || employeesLoading}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={String(emp.id)}>
                      {emp.employee_code} - {emp.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="alloc-type">
                    Leave Type
                  </label>
                  <select
                    id="alloc-type"
                    className="form-input"
                    value={allocType}
                    onChange={(e) => setAllocType(e.target.value)}
                    disabled={allocBusy}
                  >
                    {ALLOCATABLE_LEAVE_TYPES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="alloc-year">
                    Year
                  </label>
                  <input
                    id="alloc-year"
                    type="number"
                    className="form-input font-mono"
                    value={allocYear}
                    onChange={(e) => setAllocYear(e.target.value)}
                    required
                    disabled={allocBusy}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="alloc-days">
                    Days
                  </label>
                  <input
                    id="alloc-days"
                    type="number"
                    min="0"
                    step="0.5"
                    className="form-input font-mono"
                    value={allocDays}
                    onChange={(e) => setAllocDays(e.target.value)}
                    required
                    disabled={allocBusy}
                  />
                </div>
              </div>
            </form>
          </SlideOverDrawer>
        )}

        <ConfirmDialog
          open={Boolean(rejectTarget)}
          danger
          loading={actionId !== null}
          title="Reject leave request?"
          description={
            rejectTarget
              ? `Reject ${rejectTarget.employee_name}'s ${rejectTarget.leave_type} leave (${rejectTarget.start_date} → ${rejectTarget.end_date})?`
              : ""
          }
          confirmLabel="Confirm Reject"
          onClose={() => {
            if (actionId === null) setRejectTarget(null);
          }}
          onConfirm={() =>
            rejectTarget && handleRowAction(rejectTarget.id, "reject", "Leave request rejected.")
          }
        />
      </div>
    </DashboardLayout>
  );
}
