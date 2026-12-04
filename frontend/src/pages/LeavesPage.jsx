import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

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
  pending: "badge-warning",
  approved: "badge-success",
  rejected: "badge-danger",
  cancelled: "badge-neutral",
};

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

export default function LeavesPage() {
  const { role } = useAuth();
  const isAdminOrHr = role === "admin" || role === "hr";

  // Employee: balances
  const [balances, setBalances] = useState([]);
  const [balancesLoading, setBalancesLoading] = useState(!isAdminOrHr);
  const [balancesError, setBalancesError] = useState(null);

  // Employee: apply for leave form
  const [applyType, setApplyType] = useState("casual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [applyBusy, setApplyBusy] = useState(false);
  const [applySuccess, setApplySuccess] = useState(null);
  const [applyError, setApplyError] = useState(null);

  // Admin/HR: allocate leave balance form
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(isAdminOrHr);
  const [employeesError, setEmployeesError] = useState(null);
  const [allocEmployee, setAllocEmployee] = useState("");
  const [allocType, setAllocType] = useState("casual");
  const [allocYear, setAllocYear] = useState(String(new Date().getFullYear()));
  const [allocDays, setAllocDays] = useState("12");
  const [allocBusy, setAllocBusy] = useState(false);
  const [allocSuccess, setAllocSuccess] = useState(null);
  const [allocError, setAllocError] = useState(null);

  // Admin/HR: filters
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  // Leave list (Employee /me/ or Admin/HR /)
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState(null);

  // Row action state (cancel / approve / reject)
  const [actionId, setActionId] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);

  const loadBalances = useCallback(async () => {
    if (isAdminOrHr) return;
    setBalancesLoading(true);
    setBalancesError(null);
    try {
      const response = await api.get("/leaves/balance/");
      const rows = Array.isArray(response.data) ? response.data : (response.data?.results ?? []);
      setBalances(rows);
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
      const collected = [];
      let nextUrl = "/employees/";
      let pageCount = 0;
      while (nextUrl && pageCount < 20) {
        const response = await api.get(nextUrl);
        if (Array.isArray(response.data)) {
          collected.push(...response.data);
          break;
        }
        const results = response.data?.results ?? [];
        collected.push(...results);
        nextUrl = response.data?.next ?? null;
        pageCount += 1;
      }
      setEmployees(collected);
      setAllocEmployee((prev) => (prev || (collected[0] ? String(collected[0].id) : "")));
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
        const rows = Array.isArray(response.data) ? response.data : (response.data?.results ?? []);
        setLeaves(rows);
      } else {
        const response = await api.get("/leaves/me/");
        const rows = Array.isArray(response.data) ? response.data : (response.data?.results ?? []);
        setLeaves(rows);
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
    setApplySuccess(null);
    setApplyError(null);
    try {
      await api.post("/leaves/", {
        leave_type: applyType,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      });
      setApplySuccess("Leave request submitted.");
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
    setAllocSuccess(null);
    setAllocError(null);
    try {
      await api.post("/leaves/allocate-balance/", {
        employee: Number(allocEmployee),
        leave_type: allocType,
        year: Number(allocYear),
        allocated_days: allocDays,
      });
      setAllocSuccess("Leave balance allocated successfully.");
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
      await loadLeaves();
      if (!isAdminOrHr) {
        await loadBalances();
      }
    } catch (err) {
      setActionError(extractApiError(err, `Unable to ${action} leave request #${leaveId}.`));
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
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefreshAll}
          disabled={leavesLoading || balancesLoading || employeesLoading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        {!isAdminOrHr ? (
          <div className="dashboard-split">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">My Leave Balances</h2>
                  <p className="card-subtitle">Allocated, used, and remaining leave days.</p>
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
                <div className="table-wrap">
                  <table className="ems-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Year</th>
                        <th>Allocated</th>
                        <th>Used</th>
                        <th>Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {balances.map((item) => (
                        <tr key={item.id ?? `${item.leave_type}-${item.year}`}>
                          <td>
                            <span className="badge badge-accent">{item.leave_type}</span>
                          </td>
                          <td className="font-mono">{item.year}</td>
                          <td className="font-mono">{item.allocated_days}</td>
                          <td className="font-mono">{item.used_days}</td>
                          <td className="font-mono" style={{ fontWeight: 600 }}>
                            {item.remaining_days}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </DataState>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Apply for Leave</h2>
                  <p className="card-subtitle">Submit a new leave request for HR/Admin review.</p>
                </div>
              </div>

              <div className="card-body">
                <form className="form-stack" onSubmit={handleApplySubmit}>
                  <div className="form-field">
                    <label className="form-label" htmlFor="apply-leave-type">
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

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="form-field">
                      <label className="form-label" htmlFor="apply-start-date">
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

                    <div className="form-field">
                      <label className="form-label" htmlFor="apply-end-date">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="apply-reason">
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

                  <div>
                    <button type="submit" className="btn btn-primary" disabled={applyBusy}>
                      {applyBusy ? "Submitting…" : "Apply for Leave"}
                    </button>
                  </div>

                  {applySuccess && (
                    <div className="alert alert-success" role="status">
                      {applySuccess}
                    </div>
                  )}
                  {applyError && (
                    <div className="alert alert-error" role="alert">
                      {applyError}
                    </div>
                  )}
                </form>
              </div>
            </section>
          </div>
        ) : (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Allocate Leave Balance</h2>
                <p className="card-subtitle">
                  Assign annual leave days to an employee for a specific leave type and year.
                </p>
              </div>
            </div>

            <div className="card-body">
              {employeesError && (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>
                  {employeesError}
                </div>
              )}

              <form className="form-stack" onSubmit={handleAllocateSubmit}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 14,
                    alignItems: "end",
                  }}
                >
                  <div className="form-field">
                    <label className="form-label" htmlFor="alloc-employee">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="alloc-leave-type">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="alloc-year">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="alloc-days">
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

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={allocBusy || !allocEmployee}
                  >
                    {allocBusy ? "Allocating…" : "Allocate Balance"}
                  </button>
                </div>

                {allocSuccess && (
                  <div className="alert alert-success" role="status">
                    {allocSuccess}
                  </div>
                )}
                {allocError && (
                  <div className="alert alert-error" role="alert">
                    {allocError}
                  </div>
                )}
              </form>
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                {isAdminOrHr ? "Leave Requests" : "My Leave History"}
              </h2>
              <p className="card-subtitle">
                {isAdminOrHr
                  ? "Filter and approve or reject employee leave applications."
                  : "Track the status of your leave applications and cancel pending requests."}
              </p>
            </div>
          </div>

          {isAdminOrHr && (
            <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
                <div className="form-field" style={{ minWidth: 180 }}>
                  <label className="form-label" htmlFor="leave-status-filter">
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

                <div className="form-field" style={{ minWidth: 180 }}>
                  <label className="form-label" htmlFor="leave-type-filter">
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
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setStatusFilter("");
                      setTypeFilter("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>
          )}

          {(actionMessage || actionError) && (
            <div className="card-body" style={{ paddingBottom: 0 }}>
              {actionMessage && (
                <div className="alert alert-success" role="status">
                  {actionMessage}
                </div>
              )}
              {actionError && (
                <div className="alert alert-error" role="alert">
                  {actionError}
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
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    {isAdminOrHr && <th>Employee</th>}
                    {isAdminOrHr && <th>Department</th>}
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.map((leave) => {
                    const busy = actionId === leave.id;
                    const isPending = leave.status === "pending";
                    return (
                      <tr key={leave.id}>
                        {isAdminOrHr && (
                          <td>
                            <div>{leave.employee_name}</div>
                            <div
                              className="font-mono"
                              style={{ fontSize: 12, color: "var(--ink-muted)" }}
                            >
                              {leave.employee_code}
                            </div>
                          </td>
                        )}
                        {isAdminOrHr && <td>{leave.department_name || "—"}</td>}
                        <td>
                          <span className="badge badge-accent">{leave.leave_type}</span>
                        </td>
                        <td className="font-mono">
                          {leave.start_date} → {leave.end_date}
                        </td>
                        <td className="font-mono">{leave.days_requested}</td>
                        <td>{leave.reason || "—"}</td>
                        <td>
                          <span
                            className={`badge ${STATUS_BADGE_CLASS[leave.status] ?? "badge-neutral"}`}
                          >
                            {leave.status}
                          </span>
                        </td>
                        <td>
                          {isAdminOrHr ? (
                            isPending ? (
                              <div className="btn-group">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={actionId !== null}
                                  onClick={() =>
                                    handleLeaveAction(
                                      leave.id,
                                      "approve",
                                      `Approved leave request #${leave.id}.`
                                    )
                                  }
                                >
                                  {busy ? "Working…" : "Approve"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={actionId !== null}
                                  onClick={() =>
                                    handleLeaveAction(
                                      leave.id,
                                      "reject",
                                      `Rejected leave request #${leave.id}.`
                                    )
                                  }
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span style={{ color: "var(--ink-muted)", fontSize: 12.5 }}>
                                {leave.approved_by_email ? `By ${leave.approved_by_email}` : "Decided"}
                              </span>
                            )
                          ) : isPending ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={actionId !== null}
                              onClick={() =>
                                handleLeaveAction(
                                  leave.id,
                                  "cancel",
                                  `Cancelled leave request #${leave.id}.`
                                )
                              }
                            >
                              {busy ? "Cancelling…" : "Cancel"}
                            </button>
                          ) : (
                            <span style={{ color: "var(--ink-muted)", fontSize: 12.5 }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataState>
        </section>
      </div>
    </DashboardLayout>
  );
}
