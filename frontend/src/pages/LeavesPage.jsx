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
import Avatar from "../components/ui/Avatar";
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
  rejected: "bg-red-50 text-red-700 ring-red-200/70",
  cancelled: "bg-zinc-100 text-zinc-600 ring-zinc-200/70",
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

  // Admin/HR: filters
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  // Leave list (Employee /me/ or Admin/HR /)
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState(null);

  // Row & inline status state
  const [actionId, setActionId] = useState(null);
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

  async function handleLeaveAction(leaveId, action, successText) {
    setActionId(leaveId);
    setActionMessage(null);
    setActionError(null);
    try {
      await api.patch(`/leaves/${leaveId}/${action}/`);
      setActionMessage(successText);
      toast.success(successText);
      await loadLeaves();
      if (!isAdminOrHr) {
        await loadBalances();
      }
    } catch (err) {
      const msg = extractApiError(err, `Unable to ${action} leave request #${leaveId}.`);
      setActionError(msg);
      toast.error(msg);
    } finally {
      setActionId(null);
    }
  }

  function handleRefreshAll() {
    loadLeaves();
    if (isAdminOrHr) {
      loadEmployees();
    } else {
      loadBalances();
    }
  }

  const hasFilters = Boolean(statusFilter || typeFilter);

  return (
    <DashboardLayout
      title="Leaves"
      subtitle={
        isAdminOrHr
          ? "Allocate leave entitlements and review employee leave requests."
          : "View your leave balances, submit new applications, and track requests."
      }
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={leavesLoading || balancesLoading || employeesLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${leavesLoading || balancesLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {!isAdminOrHr ? (
            <button
              type="button"
              onClick={() => {
                setApplyError(null);
                setApplyDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Apply for Leave</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAllocError(null);
                setAllocDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Allocate Balance</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {!isAdminOrHr && (
          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    My Leave Balances
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Allocated, used, and remaining leave days.
                  </p>
                </div>
              </div>
            </div>

            <DataState
              loading={balancesLoading}
              error={balancesError}
              isEmpty={balances.length === 0}
              emptyTitle="No leave balances"
              emptyMessage="No leave allocations have been configured for your account yet."
              onRetry={loadBalances}
            >
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                {balances.map((item) => {
                  const total = Number(item.allocated_days ?? item.total_days ?? 0);
                  const remaining = Number(item.remaining_days ?? 0);
                  const remainingPct = clampPercent(remaining, total);
                  return (
                    <article
                      key={item.id ?? `${item.leave_type}-${item.year}`}
                      className="space-y-3 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md bg-teal-50 px-2 py-0.5 text-xs font-semibold capitalize text-teal-800 ring-1 ring-inset ring-teal-200/70">
                          {item.leave_type}
                        </span>
                        <span className="font-mono text-xs text-zinc-400">{item.year}</span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <span className="font-mono text-2xl font-semibold text-zinc-950">
                            {item.remaining_days}
                          </span>
                          <span className="ml-1.5 text-xs text-zinc-500">
                            / {total} days left
                          </span>
                        </div>
                        <span className="text-xs font-medium text-teal-700">{remainingPct}%</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/80">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${remainingPct}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-zinc-500">
                          <span>{item.used_days} used</span>
                          <span>{total} allocated</span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </DataState>
          </section>
        )}

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                {isAdminOrHr ? "Leave Requests" : "My Leave History"}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {isAdminOrHr
                  ? "Filter and approve or reject employee leave applications."
                  : "Track the status of your leave applications and cancel pending requests."}
              </p>
            </div>
            <span className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs font-medium text-zinc-600">
              {leaves.length} {leaves.length === 1 ? "request" : "requests"}
            </span>
          </div>

          {isAdminOrHr && (
            <div className="border-b border-zinc-200/80 bg-zinc-50/50 px-5 py-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-600"
                    htmlFor="leave-status-filter"
                  >
                    Status
                  </label>
                  <select
                    id="leave-status-filter"
                    className="form-input"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    {LEAVE_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value || "all"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-600"
                    htmlFor="leave-type-filter"
                  >
                    Leave Type
                  </label>
                  <select
                    id="leave-type-filter"
                    className="form-input"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                  >
                    {LEAVE_TYPE_FILTER_OPTIONS.map((opt) => (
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
                      onClick={() => {
                        setStatusFilter("");
                        setTypeFilter("");
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear filters</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {(actionMessage || actionError) && (
            <div className="border-b border-zinc-100 px-5 py-3">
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
          )}

          <DataState
            loading={leavesLoading}
            error={leavesError}
            isEmpty={leaves.length === 0}
            emptyTitle="No leave requests"
            emptyMessage={
              isAdminOrHr && hasFilters
                ? "No leave requests match the selected filters."
                : "There are no leave requests to display yet."
            }
            onRetry={loadLeaves}
          >
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  {isAdminOrHr && <th className="px-5 py-3">Employee</th>}
                  {isAdminOrHr && <th className="px-5 py-3">Department</th>}
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Dates</th>
                  <th className="px-5 py-3">Days</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {leaves.map((leave) => {
                  const busy = actionId === leave.id;
                  const isPending = leave.status === "pending";
                  return (
                    <tr
                      key={leave.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      {isAdminOrHr && (
                        <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={leave.employee_name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-950">
                                {leave.employee_name}
                              </div>
                              <div className="font-mono text-xs text-zinc-500">
                                {leave.employee_code}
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
                          <span>{leave.department_name || "—"}</span>
                        </td>
                      )}
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Type
                        </span>
                        <span className="inline-flex items-center rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-teal-800 ring-1 ring-inset ring-teal-200/70">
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
                        <span>{leave.days_requested ?? leave.days ?? "—"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Reason
                        </span>
                        <span className="truncate">{leave.reason || "—"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_BADGE_CLASS[leave.status] ??
                            "bg-zinc-100 text-zinc-600 ring-zinc-200/70"
                          }`}
                        >
                          {leave.status}
                        </span>
                      </td>
                      <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        {isAdminOrHr ? (
                          isPending ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actionId !== null}
                                onClick={() =>
                                  handleLeaveAction(
                                    leave.id,
                                    "approve",
                                    `Approved leave request #${leave.id}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-55"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{busy ? "Working…" : "Approve"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionId !== null}
                                onClick={() =>
                                  handleLeaveAction(
                                    leave.id,
                                    "reject",
                                    `Rejected leave request #${leave.id}.`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-55"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400">
                              {leave.approved_by_email ? `By ${leave.approved_by_email}` : "Decided"}
                            </span>
                          )
                        ) : isPending ? (
                          <button
                            type="button"
                            disabled={actionId !== null}
                            onClick={() =>
                              handleLeaveAction(
                                leave.id,
                                "cancel",
                                `Cancelled leave request #${leave.id}.`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-55"
                          >
                            {busy ? "Cancelling…" : "Cancel"}
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>

        {!isAdminOrHr ? (
          <SlideOverDrawer
            open={applyDrawerOpen}
            onClose={() => {
              if (!applyBusy) setApplyDrawerOpen(false);
            }}
            title="Apply for Leave"
            subtitle="Submit a new leave request for HR/Admin review."
          >
            <form className="space-y-4" onSubmit={handleApplySubmit}>
              {applyError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{applyError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="apply-leave-type">
                  Leave Type
                </label>
                <select
                  id="apply-leave-type"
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

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="apply-start-date"
                  >
                    Start Date
                  </label>
                  <input
                    id="apply-start-date"
                    type="date"
                    className="form-input"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    disabled={applyBusy}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="apply-end-date"
                  >
                    End Date
                  </label>
                  <input
                    id="apply-end-date"
                    type="date"
                    className="form-input"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    disabled={applyBusy}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="apply-reason">
                  Reason
                </label>
                <textarea
                  id="apply-reason"
                  className="form-input"
                  rows={3}
                  placeholder="Optional context for your leave request"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  disabled={applyBusy}
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setApplyDrawerOpen(false)}
                  disabled={applyBusy}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={applyBusy}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                >
                  {applyBusy ? "Submitting…" : "Submit Request"}
                </button>
              </div>
            </form>
          </SlideOverDrawer>
        ) : (
          <SlideOverDrawer
            open={allocDrawerOpen}
            onClose={() => {
              if (!allocBusy) setAllocDrawerOpen(false);
            }}
            title="Allocate Leave Balance"
            subtitle="Assign annual leave days to an employee for a specific leave type and year."
          >
            <form className="space-y-4" onSubmit={handleAllocateSubmit}>
              {employeesError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{employeesError}</span>
                </div>
              )}
              {allocError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{allocError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="alloc-employee">
                  Employee
                </label>
                <select
                  id="alloc-employee"
                  className="form-input"
                  value={allocEmployee}
                  onChange={(e) => setAllocEmployee(e.target.value)}
                  required
                  disabled={allocBusy || employeesLoading || employees.length === 0}
                >
                  {employees.length === 0 ? (
                    <option value="">
                      {employeesLoading ? "Loading employees…" : "No employees available"}
                    </option>
                  ) : (
                    employees.map((emp) => (
                      <option key={emp.id} value={String(emp.id)}>
                        {emp.employee_code} — {emp.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="alloc-leave-type"
                >
                  Leave Type
                </label>
                <select
                  id="alloc-leave-type"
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

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="alloc-year">
                    Year
                  </label>
                  <input
                    id="alloc-year"
                    type="number"
                    className="form-input font-mono"
                    min={2000}
                    max={2100}
                    value={allocYear}
                    onChange={(e) => setAllocYear(e.target.value)}
                    required
                    disabled={allocBusy}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="alloc-days">
                    Allocated Days
                  </label>
                  <input
                    id="alloc-days"
                    type="number"
                    className="form-input font-mono"
                    min={0}
                    step="0.5"
                    value={allocDays}
                    onChange={(e) => setAllocDays(e.target.value)}
                    required
                    disabled={allocBusy}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setAllocDrawerOpen(false)}
                  disabled={allocBusy}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={allocBusy || !allocEmployee}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                >
                  {allocBusy ? "Allocating…" : "Save Allocation"}
                </button>
              </div>
            </form>
          </SlideOverDrawer>
        )}
      </div>
    </DashboardLayout>
  );
}
