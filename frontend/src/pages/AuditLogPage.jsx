import { Fragment, useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError } from "../utils/apiHelpers";

const MODEL_OPTIONS = ["Employee", "Department", "Leave", "Payroll"];

const ACTION_OPTIONS = [
  { value: "create", label: "Create" },
  { value: "update", label: "Update" },
  { value: "delete", label: "Delete" },
];

const ACTION_BADGE_CLASS = {
  create: "badge-success",
  update: "badge-warning",
  delete: "badge-danger",
};

function formatTimestamp(isoString) {
  if (!isoString) return "—";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleString();
}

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
          className="btn btn-secondary btn-sm"
          onClick={loadLogs}
          disabled={loading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Audit Trail</h2>
              <p className="card-subtitle">
                {count} {count === 1 ? "event" : "events"} recorded
                {hasFilters ? " matching current filters" : ""}.
              </p>
            </div>
          </div>

          <div className="card-body">
            <div className="filter-bar">
              <div className="form-field">
                <label className="form-label" htmlFor="audit-model-filter">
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

              <div className="form-field">
                <label className="form-label" htmlFor="audit-action-filter">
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

              <div className="form-field">
                <label className="form-label" htmlFor="audit-date-from">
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

              <div className="form-field">
                <label className="form-label" htmlFor="audit-date-to">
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

              {hasFilters && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleClearFilters}
                >
                  Clear filters
                </button>
              )}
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
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Model</th>
                    <th>Record</th>
                    <th>Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => {
                    const changeEntries = Object.entries(entry.changes || {});
                    const hasChanges = changeEntries.length > 0;
                    const isExpanded = expandedId === entry.id;

                    return (
                      <Fragment key={entry.id}>
                        <tr>
                          <td className="font-mono">{formatTimestamp(entry.timestamp)}</td>
                          <td>{entry.actor_email || "System"}</td>
                          <td>
                            <span
                              className={`badge ${
                                ACTION_BADGE_CLASS[entry.action] ?? "badge-neutral"
                              }`}
                            >
                              {entry.action}
                            </span>
                          </td>
                          <td>{entry.model_name}</td>
                          <td>{entry.object_repr || `#${entry.object_id}`}</td>
                          <td>
                            {hasChanges ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => toggleRow(entry.id)}
                                aria-expanded={isExpanded}
                              >
                                {isExpanded
                                  ? "Hide diff"
                                  : `${changeEntries.length} ${
                                      changeEntries.length === 1 ? "field" : "fields"
                                    }`}
                              </button>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                        </tr>
                        {isExpanded && hasChanges && (
                          <tr>
                            <td colSpan={6}>
                              <div className="card-body" style={{ padding: "0.75rem 1rem" }}>
                                <table className="ems-table">
                                  <thead>
                                    <tr>
                                      <th>Field</th>
                                      <th>Previous</th>
                                      <th>New</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {changeEntries.map(([field, diff]) => (
                                      <tr key={field}>
                                        <td className="font-mono">{field}</td>
                                        <td className="font-mono">
                                          {formatDiffValue(diff?.old)}
                                        </td>
                                        <td className="font-mono">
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
            </div>

            {(hasPrev || hasNext) && (
              <div
                className="card-body"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span className="text-muted font-mono">Page {page}</span>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!hasPrev || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!hasNext || loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </DataState>
        </section>
      </div>
    </DashboardLayout>
  );
}
