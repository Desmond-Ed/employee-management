import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CalendarClock, Check, Palmtree, X } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import api from "../services/api";
import Avatar from "./ui/Avatar";
import ConfirmDialog from "./ui/ConfirmDialog";
import { useToast } from "./ui/useToast";

const DONUT_COLORS = [
  "#4f46e5", // indigo-600
  "#0ea5e9", // sky-500
  "#10b981", // emerald-500
  "#f59e0b", // amber-500
  "#f43f5e", // rose-500
  "#8b5cf6", // violet-500
];

const LEAVE_TYPE_PILL = {
  paid: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  casual: "bg-sky-50 text-sky-700 ring-sky-200",
  sick: "bg-amber-50 text-amber-700 ring-amber-200",
  unpaid: "bg-slate-100 text-slate-700 ring-slate-200",
};

export default function ExecutiveBentoGrid({
  departmentHeadcount = [],
  whoIsOutToday = [],
  pendingLeaves = [],
  onLeaveDecided,
}) {
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [actionError, setActionError] = useState(null);

  async function decideLeave(leave, decision) {
    setBusyId(leave.id);
    setActionError(null);
    try {
      await api.patch(`/leaves/${leave.id}/${decision}/`);
      toast.success(
        decision === "approve"
          ? `Approved leave for ${leave.employee_name}.`
          : `Rejected leave for ${leave.employee_name}.`,
      );
      setRejectTarget(null);
      await onLeaveDecided?.();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg =
        typeof detail === "string"
          ? detail
          : `Unable to ${decision} leave request #${leave.id}.`;
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* 2-Column Bento Row: Department Headcount + Pending Approvals */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Department Headcount Donut */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                Department Headcount
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Active staff distribution across departments
              </p>
            </div>
            <Link
              to="/departments"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Manage
            </Link>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center gap-6 p-5 sm:flex-row">
            {departmentHeadcount.length === 0 ? (
              <p className="py-8 text-xs text-slate-500">No active department headcount yet.</p>
            ) : (
              <>
                <div className="h-44 w-44 shrink-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={140} minHeight={140}>
                    <PieChart>
                      <Pie
                        data={departmentHeadcount}
                        dataKey="count"
                        nameKey="department_name"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={2}
                        isAnimationActive={false}
                      >
                        {departmentHeadcount.map((entry, idx) => (
                          <Cell
                            key={entry.department_id ?? entry.department_name}
                            fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [`${value} staff`, name]}
                        contentStyle={{
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <ul className="w-full flex-1 space-y-2.5 text-xs">
                  {departmentHeadcount.map((row, idx) => (
                    <li
                      key={row.department_id ?? row.department_name}
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-slate-700">
                          {row.department_name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">{row.count}</span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                          {row.percentage}%
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        {/* Right: Pending Approvals Queue */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                Pending Leave Requests
              </h2>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-200">
                {pendingLeaves.length} Pending
              </span>
            </div>
            <Link
              to="/leaves"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View All
            </Link>
          </div>

          {actionError && (
            <div className="border-b border-slate-100 px-5 py-3">
              <div
                className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            </div>
          )}

          <div className="flex-1 divide-y divide-slate-100">
            {pendingLeaves.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                <CalendarClock className="h-6 w-6 text-slate-300" aria-hidden="true" />
                <p className="text-xs font-medium text-slate-700">All caught up</p>
                <p className="text-xs text-slate-500">
                  No pending leave requests waiting for review.
                </p>
              </div>
            ) : (
              pendingLeaves.slice(0, 6).map((leave) => {
                const days = leave.days ?? leave.days_requested ?? 1;
                const isBusy = busyId === leave.id;
                return (
                  <div
                    key={leave.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={leave.employee_name} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {leave.employee_name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="capitalize">{leave.leave_type} leave</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {days} {days === 1 ? "day" : "days"}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {leave.start_date} → {leave.end_date}
                          </span>
                          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700">
                            Pending
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => setRejectTarget(leave)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-55"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => decideLeave(leave, "approve")}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-55"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isBusy ? "Working…" : "Approve"}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Bottom Strip: Who Is Out Today */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900">
              Who Is Out Today
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700">
              {whoIsOutToday.length} Out
            </span>
          </div>
          <Link to="/leaves" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
            View Leave Schedule
          </Link>
        </div>

        {whoIsOutToday.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-xs text-slate-500">
            <Palmtree className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span>Full team available — no employees have approved leave today.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {whoIsOutToday.map((person) => (
              <div
                key={`${person.employee_id}-${person.return_date}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar name={person.full_name} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900">
                      {person.full_name}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {person.designation || "Team Member"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${
                      LEAVE_TYPE_PILL[person.leave_type] ??
                      "bg-slate-100 text-slate-700 ring-slate-200"
                    }`}
                  >
                    {person.leave_type}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    Returning {person.return_date}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        danger
        loading={busyId !== null}
        title="Reject leave request?"
        description={
          rejectTarget
            ? `Reject ${rejectTarget.employee_name}'s ${rejectTarget.leave_type} leave (${rejectTarget.start_date} → ${rejectTarget.end_date})?`
            : ""
        }
        confirmLabel="Confirm Reject"
        onClose={() => {
          if (busyId === null) setRejectTarget(null);
        }}
        onConfirm={() => rejectTarget && decideLeave(rejectTarget, "reject")}
      />
    </div>
  );
}
