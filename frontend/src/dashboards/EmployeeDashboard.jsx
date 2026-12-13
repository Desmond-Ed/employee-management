import { useState } from "react";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  LogIn,
  LogOut,
  RefreshCw,
  Wallet,
} from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import { useToast } from "../components/ui/useToast";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { downloadBlob } from "../utils/download";
import { clampPercent, formatMoney } from "../utils/formatters";

export default function EmployeeDashboard() {
  const { data, loading, error, reload } = useDashboardSummary();
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceMessage, setAttendanceMessage] = useState(null);
  const [attendanceError, setAttendanceError] = useState(null);
  const [downloadingSlip, setDownloadingSlip] = useState(false);
  const [slipError, setSlipError] = useState(null);
  const toast = useToast();

  async function handleAttendanceAction(endpoint, successLabel) {
    setAttendanceBusy(true);
    setAttendanceMessage(null);
    setAttendanceError(null);
    try {
      await api.post(`/attendance/${endpoint}/`);
      setAttendanceMessage(successLabel);
      toast.success(successLabel);
      await reload();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = typeof detail === "string" ? detail : "Unable to update attendance.";
      setAttendanceError(msg);
      toast.error(msg);
    } finally {
      setAttendanceBusy(false);
    }
  }

  async function handleDownloadPayslip(payrollId) {
    setDownloadingSlip(true);
    setSlipError(null);
    try {
      await downloadBlob(`/payroll/${payrollId}/slip/`, `payslip-${payrollId}.pdf`);
      toast.success(`Downloaded payslip-${payrollId}.pdf.`);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = typeof detail === "string" ? detail : "Unable to download payslip PDF.";
      setSlipError(msg);
      toast.error(msg);
    } finally {
      setDownloadingSlip(false);
    }
  }

  const employee = data?.employee;
  const att = data?.attendance_this_month;
  const balances = data?.leave_balances ?? [];
  const latestPayroll = data?.latest_payroll;

  return (
    <DashboardLayout
      title="Employee Dashboard"
      subtitle="Personal attendance, leave balances, payslips, and notifications."
      actions={
        <button
          type="button"
          onClick={reload}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-55"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      <DataState loading={loading} error={error} isEmpty={!data} onRetry={reload}>
        {data && data.linked === false ? (
          <section className="rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">Profile Not Linked</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Employee record required for self-service features
                </p>
              </div>
              <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200/70">
                Unlinked
              </span>
            </div>
            <div className="p-5">
              <div
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800"
                role="status"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Your user account is not currently linked to an employee profile. Please contact HR
                  or an administrator to link your account.
                </span>
              </div>
            </div>
          </section>
        ) : (
          data && (
            <div className="space-y-6">
              {/* Attendance Hero Card */}
              <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={employee?.name} size="lg" />
                    <div>
                      <h2 className="text-base font-semibold tracking-tight text-zinc-950">
                        {employee?.name}
                      </h2>
                      <p className="text-xs text-zinc-500">
                        {employee?.designation || "Team Member"}
                        {employee?.department ? ` · ${employee.department}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center rounded-md bg-zinc-100 px-2.5 py-1 font-mono text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200/80">
                    {employee?.employee_code}
                  </span>
                </div>

                <div className="p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                        Today&apos;s Attendance
                      </div>
                      <p className="mt-1 text-sm text-zinc-700">
                        {att?.checked_out_today
                          ? "Checked in and checked out for today."
                          : att?.checked_in_today
                            ? "Checked in — remember to check out at the end of your shift."
                            : "You have not checked in yet today."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={attendanceBusy || Boolean(att?.checked_in_today)}
                        onClick={() => handleAttendanceAction("check-in", "Checked in for today.")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {attendanceBusy && !att?.checked_in_today ? "Checking in…" : "Check In"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          attendanceBusy || !att?.checked_in_today || Boolean(att?.checked_out_today)
                        }
                        onClick={() =>
                          handleAttendanceAction("check-out", "Checked out for today.")
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {attendanceBusy && att?.checked_in_today ? "Checking out…" : "Check Out"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {attendanceMessage && (
                    <div
                      className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
                      role="status"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{attendanceMessage}</span>
                    </div>
                  )}
                  {attendanceError && (
                    <div
                      className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                      role="alert"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{attendanceError}</span>
                    </div>
                  )}
                </div>
              </section>

              {/* Personal KPI Summary */}
              <section
                className="grid grid-cols-1 gap-4 sm:grid-cols-3"
                aria-label="My monthly summary"
              >
                <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-500">Attendance This Month</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/60">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
                    {att?.days_present ?? 0} days
                  </span>
                  <span className="font-mono text-xs text-zinc-500">
                    {att?.total_working_hours ?? "0.00"} hrs logged
                  </span>
                </article>

                <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-500">Unread Notifications</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                      <Bell className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
                    {data.unread_notifications ?? 0}
                  </span>
                  <span className="text-xs text-zinc-500">Account alerts &amp; updates</span>
                </article>

                <article className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-500">
                      Pending Acknowledgements
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-200/60">
                      <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
                    {data.pending_acknowledgements ?? 0}
                  </span>
                  <span className="text-xs text-zinc-500">Submitted performance reviews</span>
                </article>
              </section>

              {/* Leave Balances + Latest Payslip Split */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
                  <div className="flex items-start gap-3 border-b border-zinc-200/80 px-5 py-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70">
                      <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                        Leave Balances
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Current year leave entitlement &amp; usage.
                      </p>
                    </div>
                  </div>

                  {balances.length === 0 ? (
                    <div className="px-6 py-10 text-center">
                      <p className="text-sm font-semibold text-zinc-900">No leave balances</p>
                      <p className="mt-1 text-xs text-zinc-500">
                        No leave allocations have been configured for the current year.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {balances.map((item) => {
                        const remainingPct = clampPercent(
                          Number(item.remaining_days),
                          Number(item.allocated_days),
                        );
                        return (
                          <div
                            key={`${item.leave_type}-${item.year}`}
                            className="space-y-2 px-5 py-4"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold capitalize text-indigo-700 ring-1 ring-inset ring-indigo-200/70">
                                  {item.leave_type}
                                </span>
                                <span className="font-mono text-xs text-zinc-400">{item.year}</span>
                              </div>
                              <div className="font-mono text-xs text-zinc-600">
                                <span className="font-semibold text-zinc-950">
                                  {item.remaining_days}
                                </span>{" "}
                                / {item.allocated_days} days left
                              </div>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-600 transition-all"
                                style={{ width: `${remainingPct}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-[11px] text-zinc-500">
                              <span>{item.used_days} used</span>
                              <span>{remainingPct}% remaining</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
                  <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                        <Wallet className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                          Latest Finalized Payslip
                        </h2>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {latestPayroll ? latestPayroll.period_label : "Payroll summary"}
                        </p>
                      </div>
                    </div>
                    {latestPayroll && (
                      <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 ring-1 ring-inset ring-emerald-200/70">
                        {latestPayroll.period_status}
                      </span>
                    )}
                  </div>

                  {!latestPayroll ? (
                    <div className="px-6 py-10 text-center">
                      <p className="text-sm font-semibold text-zinc-900">No finalized payslip yet</p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Your payslip will appear here once a payroll period is processed.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-5 p-5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3">
                          <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            Gross Salary
                          </span>
                          <span className="mt-1 block font-mono text-base font-semibold text-zinc-900">
                            ${formatMoney(latestPayroll.gross_salary)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3">
                          <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                            Deductions
                          </span>
                          <span className="mt-1 block font-mono text-base font-semibold text-zinc-900">
                            ${formatMoney(latestPayroll.total_deductions)}
                          </span>
                        </div>
                        <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/50 p-3">
                          <span className="block text-[11px] font-medium uppercase tracking-wider text-indigo-800">
                            Net Salary
                          </span>
                          <span className="mt-1 block font-mono text-base font-semibold text-indigo-950">
                            ${formatMoney(latestPayroll.net_salary)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={downloadingSlip}
                        onClick={() => handleDownloadPayslip(latestPayroll.id)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-55 sm:w-auto"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {downloadingSlip ? "Downloading PDF…" : "Download Payslip PDF"}
                        </span>
                      </button>

                      {slipError && (
                        <div
                          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                          role="alert"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{slipError}</span>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )
        )}
      </DataState>
    </DashboardLayout>
  );
}
