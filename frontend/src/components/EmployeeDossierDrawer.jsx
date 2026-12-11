import { useEffect, useState } from "react";
import { Download, Pencil, Trash2 } from "lucide-react";
import api from "../services/api";
import { unwrapRows } from "../utils/apiHelpers";
import { downloadBlob } from "../utils/download";
import { clampPercent, formatMoney } from "../utils/formatters";
import Avatar from "./ui/Avatar";
import SlideOverDrawer from "./ui/SlideOverDrawer";
import { useToast } from "./ui/useToast";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "attendance", label: "Attendance" },
  { id: "leaves", label: "Leaves" },
  { id: "payslips", label: "Payslips" },
  { id: "performance", label: "Performance" },
];

const BAR_COLORS = {
  paid: "bg-indigo-600",
  casual: "bg-teal-500",
  sick: "bg-amber-500",
  unpaid: "bg-slate-400",
};

const STATUS_PILL = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  inactive: "bg-slate-100 text-slate-600 ring-slate-200",
  present: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
  absent: "bg-rose-50 text-rose-700 ring-rose-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  processed: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  submitted: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  acknowledged: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  draft: "bg-slate-100 text-slate-700 ring-slate-200",
};

export default function EmployeeDossierDrawer({
  employee,
  open,
  isAdmin,
  onClose,
  onQuickEdit,
  onRequestDelete,
}) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("overview");
  const [balances, setBalances] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [payslips, setPayslips] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loadingTab, setLoadingTab] = useState(false);

  useEffect(() => {
    if (open && employee?.id) {
      setActiveTab("overview");
    }
  }, [open, employee?.id]);

  useEffect(() => {
    if (!open || !employee?.id) return undefined;
    let cancelled = false;
    setLoadingTab(true);

    async function loadTabData() {
      try {
        if (activeTab === "overview") {
          const res = await api.get("/leaves/balance/", { params: { employee: employee.id } });
          if (!cancelled) setBalances(unwrapRows(res.data));
        } else if (activeTab === "attendance") {
          const res = await api.get("/attendance/", { params: { employee: employee.id } });
          if (!cancelled) setAttendance(unwrapRows(res.data));
        } else if (activeTab === "leaves") {
          const res = await api.get("/leaves/", { params: { employee: employee.id } });
          if (!cancelled) setLeaves(unwrapRows(res.data));
        } else if (activeTab === "payslips") {
          const res = await api.get("/payroll/", { params: { employee: employee.id } });
          if (!cancelled) setPayslips(unwrapRows(res.data));
        } else if (activeTab === "performance") {
          const res = await api.get("/performance/", { params: { employee: employee.id } });
          if (!cancelled) setReviews(unwrapRows(res.data));
        }
      } catch {
        // Non-fatal: tab shows empty state if optional history endpoint fails.
      } finally {
        if (!cancelled) setLoadingTab(false);
      }
    }

    loadTabData();
    return () => {
      cancelled = true;
    };
  }, [open, employee?.id, activeTab]);

  async function handleDownloadSlip(row) {
    try {
      await downloadBlob(`/payroll/${row.id}/slip/`, `payslip-${row.id}.pdf`);
      toast.success("Payslip PDF downloaded.");
    } catch {
      toast.error("Unable to download payslip PDF.");
    }
  }

  return (
    <SlideOverDrawer
      open={open && Boolean(employee)}
      onClose={onClose}
      title="Employee Details"
      subtitle={employee ? `${employee.employee_code} · ${employee.department_name || "Unassigned"}` : ""}
    >
      {employee && (
        <div className="space-y-5">
          {/* Profile Header */}
          <div className="flex items-start gap-3.5">
            <Avatar name={employee.name} email={employee.email} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold text-slate-900">{employee.name}</h3>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                    STATUS_PILL[employee.status] ?? "bg-slate-100 text-slate-700 ring-slate-200"
                  }`}
                >
                  {employee.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                {employee.designation || "Team Member"} · {employee.department_name || "Unassigned"}
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {employee.email}
                {employee.phone ? ` · ${employee.phone}` : ""}
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickEdit?.(employee)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quick Edit</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onRequestDelete?.(employee)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </div>

          {/* 5-Tab Bar */}
          <div
            className="flex gap-1 overflow-x-auto border-b border-slate-200"
            role="tablist"
            aria-label="Employee dossier sections"
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                    selected
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          {loadingTab ? (
            <div className="space-y-3 py-4" role="status">
              <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ) : (
            <>
              {activeTab === "overview" && (
                <div className="space-y-5">
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Leave Balances &amp; PTO
                    </h4>
                    {balances.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500">
                        No leave balances allocated for this employee yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {balances.map((b) => {
                          const total = Number(b.allocated_days ?? b.total_days ?? 0);
                          const used = Number(b.used_days ?? 0);
                          const remaining = Number(b.remaining_days ?? Math.max(0, total - used));
                          const pct = clampPercent(used, total);
                          return (
                            <div key={`${b.leave_type}-${b.year}`} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium capitalize text-slate-800">
                                  {b.leave_type} Leave ({b.year})
                                </span>
                                <span className="font-mono tabular-nums text-slate-500">
                                  {remaining} days remaining
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full ${
                                    BAR_COLORS[b.leave_type] ?? "bg-indigo-600"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="flex justify-between font-mono text-[11px] tabular-nums text-slate-400">
                                <span>
                                  {used} / {total} used
                                </span>
                                <span>{pct}%</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Employment Information
                    </h4>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <dt className="text-[11px] text-slate-500">Employee ID</dt>
                        <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                          {employee.employee_code}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <dt className="text-[11px] text-slate-500">Department</dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">
                          {employee.department_name || "Unassigned"}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <dt className="text-[11px] text-slate-500">Base Salary</dt>
                        <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                          ${formatMoney(employee.salary)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <dt className="text-[11px] text-slate-500">Date Joined</dt>
                        <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                          {employee.date_of_joining || "—"}
                        </dd>
                      </div>
                      <div className="col-span-2 rounded-lg bg-slate-50 p-2.5">
                        <dt className="text-[11px] text-slate-500">Email &amp; Phone</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {employee.email} {employee.phone ? `· ${employee.phone}` : ""}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              )}

              {activeTab === "attendance" && (
                <div className="space-y-2.5">
                  {attendance.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No recent attendance records found.
                    </p>
                  ) : (
                    attendance.slice(0, 10).map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold tabular-nums text-slate-900">
                            {row.date}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {row.working_hours}h worked · {row.overtime_hours}h OT
                          </div>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_PILL[row.status] ?? "bg-slate-100 text-slate-700 ring-slate-200"
                          }`}
                        >
                          {row.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "leaves" && (
                <div className="space-y-2.5">
                  {leaves.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No leave requests on file.
                    </p>
                  ) : (
                    leaves.slice(0, 10).map((lv) => (
                      <div
                        key={lv.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold capitalize text-slate-900">
                            {lv.leave_type} Leave
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {lv.start_date} → {lv.end_date} ({lv.days_requested ?? lv.days ?? 1}d)
                          </div>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_PILL[lv.status] ?? "bg-slate-100 text-slate-700 ring-slate-200"
                          }`}
                        >
                          {lv.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "payslips" && (
                <div className="space-y-2.5">
                  {payslips.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No payroll records generated yet.
                    </p>
                  ) : (
                    payslips.slice(0, 10).map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {row.period_label || `${row.period_month}/${row.period_year}`}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            Net ${formatMoney(row.net_salary)} · Gross $
                            {formatMoney(row.gross_salary)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadSlip(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>PDF</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "performance" && (
                <div className="space-y-2.5">
                  {reviews.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No performance reviews recorded yet.
                    </p>
                  ) : (
                    reviews.slice(0, 10).map((rev) => (
                      <div
                        key={rev.id}
                        className="space-y-1.5 rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{rev.review_period}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold tabular-nums text-indigo-700">
                              {rev.rating}/5
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                                STATUS_PILL[rev.status] ??
                                "bg-slate-100 text-slate-700 ring-slate-200"
                              }`}
                            >
                              {rev.status}
                            </span>
                          </div>
                        </div>
                        {rev.goals && <p className="text-[11px] text-slate-600">{rev.goals}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </SlideOverDrawer>
  );
}
