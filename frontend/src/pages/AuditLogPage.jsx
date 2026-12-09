import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, RefreshCw, ShieldCheck, X } from "lucide-react";
import DataState from "../components/DataState";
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

const ACTION_BADGE_CLASS = {
  create: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  update: "bg-amber-50 text-amber-700 ring-amber-200/70",
  delete: "bg-red-50 text-red-700 ring-red-200/70",
};

function formatDiffValue(val) {
  if (val === null || val === undefined || val === "") return "—";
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
      title="Audit Log"
      subtitle="Immutable change history for Employee, Department, Leave, and Payroll records."
      actions={
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      }
    >
      <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">Audit Trail</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {count} {count === 1 ? "event" : "events"} recorded
                {hasFilters ? " matching current filters" : ""}.
              </p>
            </div>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          )}
        </div>

        <div className="border-b border-zinc-200/80 bg-zinc-50/50 px-5 py-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label
                className="block text-xs font-medium text-zinc-600"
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
                className="block text-xs font-medium text-zinc-600"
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
              <label className="block text-xs font-medium text-zinc-600" htmlFor="audit-date-from">
                From
              </label>
              <input
                id="audit-date-from"
                type="date"
                className="form-input"
                value={dateFrom}
                onChange={handleFilterChange(setDateFrom)}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-600" htmlFor="audit-date-to">
                To
              </label>
              <input
                id="audit-date-to"
                type="date"
                className="form-input"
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
              ? "No audit events match the current filters."
              : "Changes to employees, departments, leaves, and payroll will appear here."
          }
          onRetry={loadLogs}
        >
          <table className="block w-full text-left text-[13px] md:table">
            <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Model</th>
                <th className="px-5 py-3">Record</th>
                <th className="px-5 py-3 text-right">Changes</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
              {logs.map((entry) => {
                const changeEntries = Object.entries(entry.changes || {});
                const hasChanges = changeEntries.length > 0;
                const isExpanded = expandedId === entry.id;

                return (
                  <Fragment key={entry.id}>
                    <tr className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0">
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-500 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Timestamp
                        </span>
                        <span>{formatTimestamp(entry.timestamp)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Actor
                        </span>
                        <span className="truncate font-medium">
                          {entry.actor_email || "System"}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Action
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            ACTION_BADGE_CLASS[entry.action] ??
                            "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                          }`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Model
                        </span>
                        <span>{entry.model_name}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Record
                        </span>
                        <span>{entry.object_repr || `#${entry.object_id}`}</span>
                      </td>
                      <td className="flex items-center justify-end border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        {hasChanges ? (
                          <button
                            type="button"
                            onClick={() => toggleRow(entry.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <span>
                              {isExpanded
                                ? "Hide diff"
                                : `${changeEntries.length} ${
                                    changeEntries.length === 1 ? "field" : "fields"
                                  }`}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                    {isExpanded && hasChanges && (
                      <tr className="block bg-zinc-50/90 md:table-row">
                        <td colSpan={6} className="block px-4 py-3 md:table-cell md:px-5">
                          <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                                <tr>
                                  <th className="px-3.5 py-2">Field</th>
                                  <th className="px-3.5 py-2">Previous</th>
                                  <th className="px-3.5 py-2">New</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-100 font-mono">
                                {changeEntries.map(([field, diff]) => (
                                  <tr key={field}>
                                    <td className="px-3.5 py-2 font-semibold text-zinc-800">
                                      {field}
                                    </td>
                                    <td className="px-3.5 py-2 text-red-700/80">
                                      {formatDiffValue(diff?.old)}
                                    </td>
                                    <td className="px-3.5 py-2 text-emerald-700">
                                      {formatDiffValue(diff?.new)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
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
            <div className="flex items-center justify-between border-t border-zinc-200/80 bg-zinc-50/40 px-5 py-3">
              <span className="font-mono text-xs text-zinc-500">Page {page}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrev || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={!hasNext || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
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
