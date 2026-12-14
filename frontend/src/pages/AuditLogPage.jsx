import { Fragment, useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError } from "../utils/apiHelpers";
import { formatTimestamp } from "../utils/formatters";

const MODEL_OPTIONS = ["Employee", "Department", "Leave", "Payroll"];

const ACTION_OPTIONS = [
  { value: "create", label: "Create" },
  { value: "update", label: "Update" },
  { value: "delete", label: "Delete" },
];

const ACTION_PILLS = [
  { value: "", label: "All Logs", dot: null, active: "bg-indigo-600 text-white border-indigo-600" },
  {
    value: "create",
    label: "CREATE",
    dot: "bg-emerald-500",
    active: "bg-emerald-50 text-emerald-700 border-emerald-300",
  },
  {
    value: "update",
    label: "UPDATE",
    dot: "bg-indigo-500",
    active: "bg-indigo-50 text-indigo-700 border-indigo-300",
  },
  {
    value: "delete",
    label: "DELETE",
    dot: "bg-rose-500",
    active: "bg-rose-50 text-rose-700 border-rose-300",
  },
];

const ACTION_BADGE_CLASS = {
  create: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  update: "bg-indigo-50 text-indigo-700 ring-indigo-200/70",
  delete: "bg-rose-50 text-rose-700 ring-rose-200/70",
};

function resolveStates(entry) {
  const changes = entry.changes && typeof entry.changes === "object" ? entry.changes : {};
  const previousState =
    entry.previous_state ??
    Object.fromEntries(
      Object.entries(changes)
        .filter(([, v]) => v && typeof v === "object" && "old" in v)
        .map(([k, v]) => [k, v.old]),
    );
  const newState =
    entry.new_state ??
    Object.fromEntries(
      Object.entries(changes)
        .filter(([, v]) => v && typeof v === "object" && "new" in v)
        .map(([k, v]) => [k, v.new]),
    );
  const changedFields =
    Array.isArray(entry.changed_fields) && entry.changed_fields.length > 0
      ? entry.changed_fields
      : Array.from(new Set([...Object.keys(previousState), ...Object.keys(newState)])).sort();

  return { previousState, newState, changedFields };
}

function formatJsonValue(val) {
  if (val === null || val === undefined) return "null";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modelFilter, setModelFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const hasFilters = Boolean(modelFilter || actionFilter || dateFrom || dateTo);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page };
      if (modelFilter) params.model_name = modelFilter;
      if (actionFilter) params.action = actionFilter;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;

      const response = await api.get("/audit/", { params });
      const data = response.data;
      if (Array.isArray(data)) {
        setLogs(data);
        setCount(data.length);
        setHasNext(false);
        setHasPrev(false);
      } else {
        setLogs(data?.results ?? []);
        setCount(typeof data?.count === "number" ? data.count : 0);
        setHasNext(Boolean(data?.next));
        setHasPrev(Boolean(data?.previous));
      }
    } catch (err) {
      setError(extractApiError(err, "Unable to load audit log."));
    } finally {
      setLoading(false);
    }
  }, [page, modelFilter, actionFilter, dateFrom, dateTo]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  function handleFilterChange(setter) {
    return (e) => {
      setter(e.target.value);
      setPage(1);
      setExpandedId(null);
    };
  }

  function handleActionPillClick(val) {
    setActionFilter(val);
    setPage(1);
    setExpandedId(null);
  }

  function handleClearFilters() {
    setModelFilter("");
    setActionFilter("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
    setExpandedId(null);
  }

  function toggleRow(id) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  return (
    <DashboardLayout
      title="Forensic Audit Log Explorer"
      subtitle="Immutable tamper-evident mutation history across Employee, Department, Leave, and Payroll."
      actions={
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      }
    >
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">Audit Trail</h2>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                {count} {count === 1 ? "event" : "events"} recorded
                {hasFilters ? " matching current filters" : ""}
              </p>
            </div>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          )}
        </div>

        {/* Semantic Action Filter Pills + Detailed Filter Grid */}
        <div className="space-y-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter by action type"
          >
            {ACTION_PILLS.map((pill) => {
              const isSelected = actionFilter === pill.value;
              return (
                <button
                  key={pill.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleActionPillClick(pill.value)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? pill.active
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {pill.dot && (
                    <span className={`h-2 w-2 rounded-full ${pill.dot}`} aria-hidden="true" />
                  )}
                  <span>{pill.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label
                className="block text-xs font-medium text-slate-600"
                htmlFor="audit-model-filter"
              >
                Model
              </label>
              <select
                id="audit-model-filter"
                className="form-input"
                value={modelFilter}
                onChange={handleFilterChange(setModelFilter)}
              >
                <option value="">All models</option>
                {MODEL_OPTIONS.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                className="block text-xs font-medium text-slate-600"
                htmlFor="audit-action-filter"
              >
                Action
              </label>
              <select
                id="audit-action-filter"
                className="form-input"
                value={actionFilter}
                onChange={handleFilterChange(setActionFilter)}
              >
                <option value="">All actions</option>
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600" htmlFor="audit-from">
                From Date
              </label>
              <input
                id="audit-from"
                type="date"
                className="form-input font-mono"
                value={dateFrom}
                onChange={handleFilterChange(setDateFrom)}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600" htmlFor="audit-to">
                To Date
              </label>
              <input
                id="audit-to"
                type="date"
                className="form-input font-mono"
                value={dateTo}
                onChange={handleFilterChange(setDateTo)}
              />
            </div>
          </div>
        </div>

        <DataState
          loading={loading}
          error={error}
          isEmpty={logs.length === 0}
          emptyTitle="No audit events found"
          emptyMessage={
            hasFilters
              ? "No audit events match the selected filters."
              : "Changes to audited records will appear here automatically."
          }
          emptyAction={
            hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setModelFilter("");
                  setActionFilter("");
                  setDateFrom("");
                  setDateTo("");
                  setPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            ) : null
          }
          onRetry={loadLogs}
        >
          <table className="block w-full text-left text-[13px] md:table">
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
              <tr>
                <th scope="col" className="px-5 py-3">Timestamp</th>
                <th scope="col" className="px-5 py-3">Actor</th>
                <th scope="col" className="px-5 py-3">Action</th>
                <th scope="col" className="px-5 py-3">Model</th>
                <th scope="col" className="px-5 py-3">Record</th>
                <th scope="col" className="px-5 py-3 text-right">Diff View</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
              {logs.map((entry) => {
                const { previousState, newState, changedFields } = resolveStates(entry);
                const hasDiff = changedFields.length > 0;
                const isExpanded = expandedId === entry.id;

                return (
                  <Fragment key={entry.id}>
                    <tr className="block space-y-2 p-4 transition-colors hover:bg-slate-50/70 md:table-row md:space-y-0 md:p-0">
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs tabular-nums text-slate-500 md:table-cell md:px-5 md:py-3.5">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Timestamp
                        </span>
                        <span>{formatTimestamp(entry.timestamp)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-slate-700 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Actor
                        </span>
                        <div className="flex items-center gap-2">
                          <Avatar email={entry.actor_email || "System"} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900">
                              {entry.actor_email || "System"}
                            </div>
                            {entry.actor_role && (
                              <div className="text-[11px] uppercase text-slate-400">
                                {entry.actor_role}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Action
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ring-1 ring-inset ${
                            ACTION_BADGE_CLASS[entry.action] ??
                            "bg-slate-100 text-slate-700 ring-slate-200/70"
                          }`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-slate-600 md:table-cell md:px-5 md:py-3.5">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Model
                        </span>
                        <span>{entry.model_name}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-medium text-slate-900 md:table-cell md:px-5 md:py-3.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                          Record
                        </span>
                        <span>{entry.object_repr || `#${entry.object_id}`}</span>
                      </td>
                      <td className="flex items-center justify-end border-t border-slate-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3.5 md:text-right">
                        {hasDiff ? (
                          <button
                            type="button"
                            onClick={() => toggleRow(entry.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700"
                          >
                            <span>
                              {changedFields.length}{" "}
                              {changedFields.length === 1 ? "field" : "fields"}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && hasDiff && (
                      <tr className="block bg-slate-50/80 md:table-row">
                        <td colSpan={6} className="block px-5 py-4 md:table-cell">
                          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                            <span className="font-semibold text-slate-700">
                              Mutation Diff · {entry.model_name} #{entry.object_id}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums">
                              {changedFields.join(", ")}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {/* Left Pane: PREVIOUS STATE (-) */}
                            <div className="overflow-hidden rounded-lg border border-rose-200 bg-rose-50/70">
                              <div className="border-b border-rose-200 bg-rose-100/70 px-3.5 py-1.5 font-mono text-[11px] font-semibold tracking-wider text-rose-800">
                                PREVIOUS STATE (-)
                              </div>
                              <div className="space-y-1 p-3.5 font-mono text-xs tabular-nums text-rose-950">
                                {changedFields.map((field) => (
                                  <div key={field} className="flex items-start gap-2">
                                    <span className="select-none font-bold text-rose-600">-</span>
                                    <span className="font-semibold text-rose-800">{field}:</span>
                                    <span className="break-all text-rose-900">
                                      {formatJsonValue(previousState[field])}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Right Pane: NEW STATE (+) */}
                            <div className="overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50/70">
                              <div className="border-b border-emerald-200 bg-emerald-100/70 px-3.5 py-1.5 font-mono text-[11px] font-semibold tracking-wider text-emerald-800">
                                NEW STATE (+)
                              </div>
                              <div className="space-y-1 p-3.5 font-mono text-xs tabular-nums text-emerald-950">
                                {changedFields.map((field) => (
                                  <div key={field} className="flex items-start gap-2">
                                    <span className="select-none font-bold text-emerald-600">+</span>
                                    <span className="font-semibold text-emerald-800">{field}:</span>
                                    <span className="break-all text-emerald-900">
                                      {formatJsonValue(newState[field])}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>

          {(hasPrev || hasNext) && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-5 py-3 text-xs">
              <span className="font-mono tabular-nums text-slate-500">Page {page}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrev || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={!hasNext || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </DataState>
      </section>
    </DashboardLayout>
  );
}
