import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import api from "../services/api";
import { unwrapRows } from "../utils/apiHelpers";
import Avatar from "./ui/Avatar";

const BAR_COLORS = {
  paid: "bg-indigo-600 text-white",
  sick: "bg-amber-500 text-white",
  casual: "bg-emerald-600 text-white",
  unpaid: "bg-slate-500 text-white",
};

function toIsoDate(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(base, offset) {
  const next = new Date(base);
  next.setDate(next.getDate() + offset);
  return next;
}

export default function TeamAvailabilityGantt({ refreshKey = 0 }) {
  const [windowOffset, setWindowOffset] = useState(0);
  const [approvedLeaves, setApprovedLeaves] = useState([]);
  const [loading, setLoading] = useState(true);

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const shifted = addDays(start, windowOffset);
    return Array.from({ length: 14 }, (_, idx) => {
      const dt = addDays(shifted, idx);
      return {
        iso: toIsoDate(dt),
        weekday: dt.toLocaleDateString(undefined, { weekday: "short" }),
        dayNum: String(dt.getDate()).padStart(2, "0"),
      };
    });
  }, [windowOffset]);

  const startIso = days[0].iso;
  const endIso = days[days.length - 1].iso;

  const loadWindow = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get("/leaves/", {
        params: { status: "approved", start_date: startIso, end_date: endIso },
      });
      setApprovedLeaves(unwrapRows(response.data));
    } catch {
      setApprovedLeaves([]);
    } finally {
      setLoading(false);
    }
  }, [startIso, endIso]);

  useEffect(() => {
    loadWindow();
  }, [loadWindow, refreshKey]);

  const { overlapDaySet, overlapDepartments } = useMemo(() => {
    const daySet = new Set();
    const deptSet = new Set();

    days.forEach((day) => {
      const countsByDept = new Map();
      approvedLeaves.forEach((lv) => {
        if (lv.start_date <= day.iso && lv.end_date >= day.iso) {
          const dept = lv.department_name || "General";
          countsByDept.set(dept, (countsByDept.get(dept) || 0) + 1);
        }
      });
      countsByDept.forEach((count, dept) => {
        if (count >= 2) {
          daySet.add(day.iso);
          deptSet.add(dept);
        }
      });
    });

    return {
      overlapDaySet: daySet,
      overlapDepartments: Array.from(deptSet),
    };
  }, [approvedLeaves, days]);

  const rowsByEmployee = useMemo(() => {
    const map = new Map();
    approvedLeaves.forEach((lv) => {
      const key = lv.employee ?? lv.employee_name;
      if (!map.has(key)) {
        map.set(key, {
          key,
          employee_name: lv.employee_name || "Employee",
          department_name: lv.department_name || "Unassigned",
          leaves: [],
        });
      }
      map.get(key).leaves.push(lv);
    });
    return Array.from(map.values());
  }, [approvedLeaves]);

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-900">
            Team Availability Timeline
          </h2>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
            {startIso} → {endIso} · {approvedLeaves.length} approved{" "}
            {approvedLeaves.length === 1 ? "absence" : "absences"}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            aria-label="Previous 14 days"
            onClick={() => setWindowOffset((prev) => prev - 7)}
            className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setWindowOffset(0)}
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next 14 days"
            onClick={() => setWindowOffset((prev) => prev + 7)}
            className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {overlapDaySet.size > 0 && (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Department overlap alert: {overlapDepartments.join(", ")} ({overlapDaySet.size}{" "}
            overlapping {overlapDaySet.size === 1 ? "day" : "days"})
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        {loading ? (
          <div className="space-y-2 p-5">
            <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : rowsByEmployee.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            No approved leaves scheduled in this 14-day window.
          </div>
        ) : (
          <div className="min-w-[680px]">
            {/* Day Header */}
            <div className="grid grid-cols-[180px_repeat(14,minmax(0,1fr))] border-b border-slate-200 bg-slate-50 text-center text-[11px]">
              <div className="px-4 py-2 text-left font-semibold uppercase tracking-wider text-slate-500">
                Team Member
              </div>
              {days.map((day) => {
                const isOverlap = overlapDaySet.has(day.iso);
                return (
                  <div
                    key={day.iso}
                    className={`border-l border-slate-200/70 py-1.5 ${
                      isOverlap ? "bg-amber-100/70 text-amber-900" : "text-slate-500"
                    }`}
                  >
                    <div className="text-[10px]">{day.weekday}</div>
                    <div className="font-mono font-semibold tabular-nums">{day.dayNum}</div>
                  </div>
                );
              })}
            </div>

            {/* Employee Rows */}
            <div className="divide-y divide-slate-100">
              {rowsByEmployee.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-[180px_repeat(14,minmax(0,1fr))] items-center text-xs"
                >
                  <div className="flex items-center gap-2 px-4 py-2.5">
                    <Avatar name={row.employee_name} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">
                        {row.employee_name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {row.department_name}
                      </div>
                    </div>
                  </div>
                  {days.map((day) => {
                    const match = row.leaves.find(
                      (lv) => lv.start_date <= day.iso && lv.end_date >= day.iso,
                    );
                    const isOverlap = overlapDaySet.has(day.iso);
                    return (
                      <div
                        key={day.iso}
                        className={`flex h-11 items-center justify-center border-l border-slate-100 px-0.5 ${
                          isOverlap ? "bg-amber-50/70" : ""
                        }`}
                      >
                        {match && (
                          <div
                            title={`${row.employee_name}: ${match.leave_type} (${match.start_date} → ${match.end_date})`}
                            className={`h-6 w-full rounded-md text-center text-[10px] leading-6 font-medium capitalize ${
                              BAR_COLORS[match.leave_type] ?? "bg-indigo-600 text-white"
                            }`}
                          >
                            {match.start_date === day.iso ? match.leave_type.slice(0, 3) : ""}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" /> Paid Leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Sick Leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Casual Leave
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-200 ring-1 ring-amber-400" /> Department
          Overlap
        </span>
      </div>
    </section>
  );
}
