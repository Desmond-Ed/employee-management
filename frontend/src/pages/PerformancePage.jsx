import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

const REVIEW_BADGE_CLASS = {
  draft: "badge-neutral",
  submitted: "badge-warning",
  acknowledged: "badge-success",
};

function unwrapRows(data) {
  return Array.isArray(data) ? data : (data?.results ?? []);
}

function extractApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const firstKey = Object.keys(data)[0];
    const val = data[firstKey];
    if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
    if (typeof val === "string") return val;
  }
  return fallback;
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

const INITIAL_FORM = {
  employee: "",
  review_period: "",
  review_date: getTodayIso(),
  rating: "5",
  goals: "",
  strengths: "",
  areas_for_improvement: "",
  comments: "",
};

export default function PerformancePage() {
  const { role } = useAuth();
  const isAdminOrHr = role === "admin" || role === "hr";

  // Employee self-service state
  const [myReviews, setMyReviews] = useState([]);
  const [myLoading, setMyLoading] = useState(true);
  const [myError, setMyError] = useState(null);
  const [ackBusyId, setAckBusyId] = useState(null);
  const [ackError, setAckError] = useState(null);
  const [ackSuccess, setAckSuccess] = useState(null);

  // Admin/HR state
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");

  // Create form state
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  // Row actions
  const [rowBusyId, setRowBusyId] = useState(null);
  const [rowActionError, setRowActionError] = useState(null);
  const [rowActionMessage, setRowActionMessage] = useState(null);

  const loadMyReviews = useCallback(async () => {
    setMyLoading(true);
    setMyError(null);
    try {
      const response = await api.get("/performance/me/");
      setMyReviews(unwrapRows(response.data));
    } catch (err) {
      setMyError(extractApiError(err, "Unable to load your performance reviews."));
    } finally {
      setMyLoading(false);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const response = await api.get("/performance/summary/");
      setSummary(response.data);
    } catch {
      // Keep summary silent if unavailable; reviews table reports load errors.
    }
  }, []);

  const loadEmployees = useCallback(async () => {
    try {
      const collected = [];
      let nextUrl = "/employees/";
      let guard = 0;
      while (nextUrl && guard < 20) {
        const response = await api.get(nextUrl);
        collected.push(...unwrapRows(response.data));
        nextUrl = Array.isArray(response.data) ? null : response.data?.next ?? null;
        guard += 1;
      }
      setEmployees(collected);
    } catch {
      setEmployees([]);
    }
  }, []);

  const loadReviews = useCallback(async (statusValue) => {
    setReviewsLoading(true);
    setReviewsError(null);
    try {
      const params = statusValue ? { status: statusValue } : {};
      const response = await api.get("/performance/", { params });
      setReviews(unwrapRows(response.data));
    } catch (err) {
      setReviewsError(extractApiError(err, "Unable to load performance reviews."));
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdminOrHr) {
      loadSummary();
      loadEmployees();
    } else {
      loadMyReviews();
    }
  }, [isAdminOrHr, loadSummary, loadEmployees, loadMyReviews]);

  useEffect(() => {
    if (isAdminOrHr) {
      loadReviews(statusFilter);
    }
  }, [isAdminOrHr, statusFilter, loadReviews]);

  async function handleAcknowledge(reviewId) {
    setAckBusyId(reviewId);
    setAckError(null);
    setAckSuccess(null);
    try {
      await api.post(`/performance/${reviewId}/acknowledge/`);
      setAckSuccess("Performance review acknowledged.");
      await loadMyReviews();
    } catch (err) {
      setAckError(extractApiError(err, "Unable to acknowledge performance review."));
    } finally {
      setAckBusyId(null);
    }
  }

  async function handleCreateReview(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      await api.post("/performance/", {
        employee: Number(formState.employee),
        review_period: formState.review_period,
        review_date: formState.review_date,
        rating: Number(formState.rating),
        goals: formState.goals,
        strengths: formState.strengths,
        areas_for_improvement: formState.areas_for_improvement,
        comments: formState.comments,
      });
      setFormSuccess("Draft performance review created.");
      setFormState({ ...INITIAL_FORM, review_date: getTodayIso() });
      await Promise.all([loadReviews(statusFilter), loadSummary()]);
    } catch (err) {
      setFormError(extractApiError(err, "Unable to create performance review."));
    } finally {
      setCreating(false);
    }
  }

  async function handleSubmitReview(reviewId) {
    setRowBusyId(reviewId);
    setRowActionError(null);
    setRowActionMessage(null);
    try {
      await api.post(`/performance/${reviewId}/submit/`);
      setRowActionMessage("Review submitted to employee.");
      await Promise.all([loadReviews(statusFilter), loadSummary()]);
    } catch (err) {
      setRowActionError(extractApiError(err, "Unable to submit performance review."));
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleDeleteReview(reviewId) {
    setRowBusyId(reviewId);
    setRowActionError(null);
    setRowActionMessage(null);
    try {
      await api.delete(`/performance/${reviewId}/`);
      setRowActionMessage("Performance review deleted.");
      await Promise.all([loadReviews(statusFilter), loadSummary()]);
    } catch (err) {
      setRowActionError(extractApiError(err, "Unable to delete performance review."));
    } finally {
      setRowBusyId(null);
    }
  }

  function handleRefresh() {
    if (isAdminOrHr) {
      loadSummary();
      loadReviews(statusFilter);
    } else {
      loadMyReviews();
    }
  }

  return (
    <DashboardLayout
      title="Performance Reviews"
      subtitle={
        isAdminOrHr
          ? "Create, submit, and monitor employee performance evaluations."
          : "Review your submitted evaluations and acknowledge feedback."
      }
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={isAdminOrHr ? reviewsLoading : myLoading}
        >
          Refresh
        </button>
      }
    >
      {!isAdminOrHr ? (
        <div className="dashboard-stack">
          {ackError && (
            <div className="alert alert-error" role="alert">
              {ackError}
            </div>
          )}
          {ackSuccess && (
            <div className="alert alert-success" role="status">
              {ackSuccess}
            </div>
          )}

          <DataState
            loading={myLoading}
            error={myError}
            isEmpty={myReviews.length === 0}
            emptyTitle="No performance reviews"
            emptyMessage="Submitted performance reviews will appear here once shared by HR or Admin."
            onRetry={loadMyReviews}
          >
            <div className="dashboard-stack">
              {myReviews.map((review) => (
                <section className="card" key={review.id}>
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">{review.review_period}</h2>
                      <p className="card-subtitle">
                        Review Date: {review.review_date} · Reviewer:{" "}
                        {review.reviewer_email || "—"}
                      </p>
                    </div>
                    <div className="btn-group">
                      <span className="badge badge-accent font-mono">
                        Rating: {review.rating} / 5
                      </span>
                      <span
                        className={`badge ${REVIEW_BADGE_CLASS[review.status] ?? "badge-neutral"}`}
                      >
                        {review.status}
                      </span>
                      {review.status === "submitted" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={ackBusyId === review.id}
                          onClick={() => handleAcknowledge(review.id)}
                        >
                          {ackBusyId === review.id ? "Acknowledging…" : "Acknowledge"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="card-body">
                    <div className="key-value-list">
                      <div className="kv-item">
                        <span className="kv-label">Goals</span>
                        <span className="kv-value" style={{ fontWeight: 400, fontSize: 14 }}>
                          {review.goals || "—"}
                        </span>
                      </div>
                      <div className="kv-item">
                        <span className="kv-label">Strengths</span>
                        <span className="kv-value" style={{ fontWeight: 400, fontSize: 14 }}>
                          {review.strengths || "—"}
                        </span>
                      </div>
                      <div className="kv-item">
                        <span className="kv-label">Areas for Improvement</span>
                        <span className="kv-value" style={{ fontWeight: 400, fontSize: 14 }}>
                          {review.areas_for_improvement || "—"}
                        </span>
                      </div>
                      <div className="kv-item">
                        <span className="kv-label">Comments</span>
                        <span className="kv-value" style={{ fontWeight: 400, fontSize: 14 }}>
                          {review.comments || "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </DataState>
        </div>
      ) : (
        <div className="dashboard-stack">
          <section className="stat-grid" aria-label="Performance summary">
            <article className="stat-card">
              <span className="stat-label">Total Reviews</span>
              <span className="stat-value">{summary?.total_reviews ?? 0}</span>
              <span className="stat-meta">Across all review cycles</span>
            </article>

            <article className="stat-card">
              <span className="stat-label">Average Rating</span>
              <span className="stat-value">
                {summary?.average_rating != null ? `${summary.average_rating} / 5` : "—"}
              </span>
              <span className="stat-meta">Mean evaluation score</span>
            </article>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Create Performance Review</h2>
                <p className="card-subtitle">
                  Reviews start in draft status until submitted to the employee.
                </p>
              </div>
            </div>
            <div className="card-body">
              <form className="form-stack" onSubmit={handleCreateReview}>
                {formError && (
                  <div className="alert alert-error" role="alert">
                    {formError}
                  </div>
                )}
                {formSuccess && (
                  <div className="alert alert-success" role="status">
                    {formSuccess}
                  </div>
                )}

                <div className="dashboard-split">
                  <div className="form-field">
                    <label className="form-label" htmlFor="review-employee">
                      Employee
                    </label>
                    <select
                      id="review-employee"
                      className="form-input"
                      value={formState.employee}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, employee: e.target.value }))
                      }
                      required
                    >
                      <option value="">Select an employee…</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-period">
                      Review Period
                    </label>
                    <input
                      id="review-period"
                      className="form-input"
                      type="text"
                      placeholder="e.g. 2026-Q4"
                      value={formState.review_period}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, review_period: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-date">
                      Review Date
                    </label>
                    <input
                      id="review-date"
                      className="form-input"
                      type="date"
                      value={formState.review_date}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, review_date: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-rating">
                      Rating (1–5)
                    </label>
                    <input
                      id="review-rating"
                      className="form-input"
                      type="number"
                      min={1}
                      max={5}
                      value={formState.rating}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, rating: e.target.value }))
                      }
                      required
                    />
                  </div>
                </div>

                <div className="dashboard-split">
                  <div className="form-field">
                    <label className="form-label" htmlFor="review-goals">
                      Goals
                    </label>
                    <textarea
                      id="review-goals"
                      className="form-input"
                      rows={3}
                      value={formState.goals}
                      onChange={(e) => setFormState((prev) => ({ ...prev, goals: e.target.value }))}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-strengths">
                      Strengths
                    </label>
                    <textarea
                      id="review-strengths"
                      className="form-input"
                      rows={3}
                      value={formState.strengths}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, strengths: e.target.value }))
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-improvements">
                      Areas for Improvement
                    </label>
                    <textarea
                      id="review-improvements"
                      className="form-input"
                      rows={3}
                      value={formState.areas_for_improvement}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          areas_for_improvement: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="review-comments">
                      Comments
                    </label>
                    <textarea
                      id="review-comments"
                      className="form-input"
                      rows={3}
                      value={formState.comments}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, comments: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div>
                  <button type="submit" className="btn btn-primary" disabled={creating}>
                    {creating ? "Creating…" : "Create Draft Review"}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Performance Reviews</h2>
                <p className="card-subtitle">Filter by status, submit drafts, or remove entries.</p>
              </div>
              <div className="btn-group">
                <label className="form-label" htmlFor="review-status-filter">
                  Status
                </label>
                <select
                  id="review-status-filter"
                  className="form-input"
                  style={{ width: "auto" }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">All</option>
                  <option value="draft">Draft</option>
                  <option value="submitted">Submitted</option>
                  <option value="acknowledged">Acknowledged</option>
                </select>
              </div>
            </div>

            {(rowActionError || rowActionMessage) && (
              <div className="card-body" style={{ paddingBottom: 0 }}>
                {rowActionError && (
                  <div className="alert alert-error" role="alert">
                    {rowActionError}
                  </div>
                )}
                {rowActionMessage && (
                  <div className="alert alert-success" role="status">
                    {rowActionMessage}
                  </div>
                )}
              </div>
            )}

            <DataState
              loading={reviewsLoading}
              error={reviewsError}
              isEmpty={reviews.length === 0}
              emptyTitle="No reviews found"
              emptyMessage="Create a performance review above or clear the status filter."
              onRetry={() => loadReviews(statusFilter)}
            >
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Period</th>
                      <th>Date</th>
                      <th>Rating</th>
                      <th>Status</th>
                      <th>Reviewer</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.map((review) => {
                      const isBusy = rowBusyId === review.id;
                      return (
                        <tr key={review.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{review.employee_name}</div>
                            <div className="font-mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                              {review.employee_code}
                            </div>
                          </td>
                          <td>{review.review_period}</td>
                          <td className="font-mono">{review.review_date}</td>
                          <td className="font-mono">{review.rating} / 5</td>
                          <td>
                            <span
                              className={`badge ${REVIEW_BADGE_CLASS[review.status] ?? "badge-neutral"}`}
                            >
                              {review.status}
                            </span>
                          </td>
                          <td>{review.reviewer_email || "—"}</td>
                          <td>
                            <div className="btn-group">
                              {review.status === "draft" && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isBusy}
                                  onClick={() => handleSubmitReview(review.id)}
                                >
                                  {isBusy ? "Submitting…" : "Submit to Employee"}
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={isBusy}
                                onClick={() => handleDeleteReview(review.id)}
                              >
                                Delete
                              </button>
                            </div>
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
      )}
    </DashboardLayout>
  );
}
