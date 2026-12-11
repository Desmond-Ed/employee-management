import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  Send,
  Star,
  Trash2,
} from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";

const REVIEW_BADGE_CLASS = {
  draft: "bg-zinc-100 text-zinc-700 ring-zinc-200/70",
  submitted: "bg-amber-50 text-amber-700 ring-amber-200/70",
  acknowledged: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
};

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

function RatingStars({ rating }) {
  const numeric = Number(rating ?? 0);
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200/70">
      <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
      <span>{numeric} / 5</span>
    </span>
  );
}

export default function PerformancePage() {
  const { role } = useAuth();
  const toast = useToast();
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

  // Create drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);

  // Row actions & ConfirmDialog delete
  const [rowBusyId, setRowBusyId] = useState(null);
  const [rowActionError, setRowActionError] = useState(null);
  const [rowActionMessage, setRowActionMessage] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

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
      const collected = await fetchAllPages("/employees/");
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
      toast.success("Performance review acknowledged.");
      await loadMyReviews();
    } catch (err) {
      const msg = extractApiError(err, "Unable to acknowledge performance review.");
      setAckError(msg);
      toast.error(msg);
    } finally {
      setAckBusyId(null);
    }
  }

  async function handleCreateReview(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    setRowActionMessage(null);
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
      setRowActionMessage("Draft performance review created.");
      toast.success("Draft performance review created.");
      setDrawerOpen(false);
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
      toast.success("Review submitted to employee.");
      await Promise.all([loadReviews(statusFilter), loadSummary()]);
    } catch (err) {
      const msg = extractApiError(err, "Unable to submit performance review.");
      setRowActionError(msg);
      toast.error(msg);
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleConfirmDeleteReview() {
    if (!deleteTarget) return;
    setDeleting(true);
    setRowActionError(null);
    setRowActionMessage(null);
    try {
      await api.delete(`/performance/${deleteTarget.id}/`);
      setRowActionMessage("Performance review deleted.");
      toast.success("Performance review deleted.");
      setDeleteTarget(null);
      await Promise.all([loadReviews(statusFilter), loadSummary()]);
    } catch (err) {
      const msg = extractApiError(err, "Unable to delete performance review.");
      setRowActionError(msg);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isAdminOrHr ? reviewsLoading : myLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                (isAdminOrHr ? reviewsLoading : myLoading) ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {isAdminOrHr && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Review</span>
            </button>
          )}
        </div>
      }
    >
      {!isAdminOrHr ? (
        <div className="space-y-5">
          {ackError && (
            <div
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              role="alert"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{ackError}</span>
            </div>
          )}
          {ackSuccess && (
            <div
              className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-medium text-teal-800"
              role="status"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{ackSuccess}</span>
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
            <div className="space-y-5">
              {myReviews.map((review) => (
                <section
                  className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs"
                  key={review.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
                    <div>
                      <h2 className="text-base font-semibold tracking-tight text-zinc-950">
                        {review.review_period}
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Review Date: <span className="font-mono">{review.review_date}</span> ·
                        Reviewer: {review.reviewer_email || "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <RatingStars rating={review.rating} />
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                          REVIEW_BADGE_CLASS[review.status] ??
                          "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                        }`}
                      >
                        {review.status}
                      </span>
                      {review.status === "submitted" && (
                        <button
                          type="button"
                          disabled={ackBusyId === review.id}
                          onClick={() => handleAcknowledge(review.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {ackBusyId === review.id ? "Acknowledging…" : "Acknowledge"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
                    <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3.5">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Goals
                      </span>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-800">
                        {review.goals || "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3.5">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Strengths
                      </span>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-800">
                        {review.strengths || "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3.5">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Areas for Improvement
                      </span>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-800">
                        {review.areas_for_improvement || "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3.5">
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Comments
                      </span>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-800">
                        {review.comments || "—"}
                      </p>
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </DataState>
        </div>
      ) : (
        <div className="space-y-6">
          <section
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            aria-label="Performance summary"
          >
            <article className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">Total Reviews</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-950">
                {summary?.total_reviews ?? 0}
              </span>
              <span className="text-xs text-zinc-500">Across all review cycles</span>
            </article>

            <article className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">Average Rating</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-200/60">
                  <Award className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900">
                {summary?.average_rating != null ? `${summary.average_rating} / 5` : "—"}
              </span>
              <span className="text-xs text-slate-500">Mean evaluation score</span>
            </article>
          </section>

          {/* Performance Review Cycle Stage Tracker */}
          <section
            className="rounded-xl border border-slate-200 bg-white p-5"
            aria-label="Performance Review Cycle Tracker"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                  Performance Review Cycle Tracker
                </h2>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  Active Cycle
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {summary?.total_reviews ?? 0} total reviews
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  key: "draft",
                  label: "1. Draft",
                  count: summary?.status_counts?.draft ?? 0,
                  bar: "bg-slate-500",
                  pill: "bg-slate-100 text-slate-700",
                },
                {
                  key: "submitted",
                  label: "2. Submitted",
                  count: summary?.status_counts?.submitted ?? 0,
                  bar: "bg-indigo-600",
                  pill: "bg-indigo-50 text-indigo-700",
                },
                {
                  key: "acknowledged",
                  label: "3. Acknowledged",
                  count: summary?.status_counts?.acknowledged ?? 0,
                  bar: "bg-emerald-600",
                  pill: "bg-emerald-50 text-emerald-700",
                },
              ].map((stage) => {
                const total = summary?.total_reviews || 0;
                const pct = total > 0 ? Math.round((stage.count / total) * 100) : 0;
                return (
                  <div
                    key={stage.key}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{stage.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${stage.pill}`}
                      >
                        {stage.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                      <div
                        className={`h-full rounded-full transition-all ${stage.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex flex-col gap-3 border-b border-zinc-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Performance Reviews
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Filter by status, submit drafts, or remove entries.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-zinc-600" htmlFor="review-status-filter">
                  Status
                </label>
                <select
                  id="review-status-filter"
                  className="form-input w-40"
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
              <div className="border-b border-zinc-100 px-5 py-3">
                {rowActionError && (
                  <div
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{rowActionError}</span>
                  </div>
                )}
                {rowActionMessage && (
                  <div
                    className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800"
                    role="status"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{rowActionMessage}</span>
                  </div>
                )}
              </div>
            )}

            <DataState
              loading={reviewsLoading}
              error={reviewsError}
              isEmpty={reviews.length === 0}
              emptyTitle="No reviews found"
              emptyMessage="Click Create Review or clear the status filter."
              onRetry={() => loadReviews(statusFilter)}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Rating</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Reviewer</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {reviews.map((review) => {
                    const isBusy = rowBusyId === review.id;
                    return (
                      <tr
                        key={review.id}
                        className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                      >
                        <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={review.employee_name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-950">
                                {review.employee_name}
                              </div>
                              <div className="font-mono text-xs text-zinc-500">
                                {review.employee_code}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Period
                          </span>
                          <span>{review.review_period}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Date
                          </span>
                          <span>{review.review_date}</span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Rating
                          </span>
                          <RatingStars rating={review.rating} />
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Status
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                              REVIEW_BADGE_CLASS[review.status] ??
                              "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                            }`}
                          >
                            {review.status}
                          </span>
                        </td>
                        <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                            Reviewer
                          </span>
                          <span>{review.reviewer_email || "—"}</span>
                        </td>
                        <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {review.status === "draft" && (
                              <button
                                type="button"
                                disabled={isBusy || deleting}
                                onClick={() => handleSubmitReview(review.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-55"
                              >
                                <Send className="h-3 w-3" aria-hidden="true" />
                                <span>{isBusy ? "Submitting…" : "Submit to Employee"}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy || deleting}
                              onClick={() => setDeleteTarget(review)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-55"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataState>
          </section>

          <SlideOverDrawer
            open={drawerOpen}
            onClose={() => {
              if (!creating) setDrawerOpen(false);
            }}
            title="Create Performance Review"
            subtitle="Reviews start in draft status until submitted to the employee."
          >
            <form className="space-y-4" onSubmit={handleCreateReview}>
              {formError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="review-employee">
                  Employee
                </label>
                <select
                  id="review-employee"
                  className="form-input"
                  value={formState.employee}
                  onChange={(e) => setFormState((prev) => ({ ...prev, employee: e.target.value }))}
                  required
                  disabled={creating}
                >
                  <option value="">Select an employee…</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="review-period">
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
                    disabled={creating}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="review-date">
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
                    disabled={creating}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="review-rating">
                  Rating (1–5)
                </label>
                <input
                  id="review-rating"
                  className="form-input font-mono"
                  type="number"
                  min={1}
                  max={5}
                  value={formState.rating}
                  onChange={(e) => setFormState((prev) => ({ ...prev, rating: e.target.value }))}
                  required
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="review-goals">
                  Goals
                </label>
                <textarea
                  id="review-goals"
                  className="form-input"
                  rows={2}
                  value={formState.goals}
                  onChange={(e) => setFormState((prev) => ({ ...prev, goals: e.target.value }))}
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="review-strengths"
                >
                  Strengths
                </label>
                <textarea
                  id="review-strengths"
                  className="form-input"
                  rows={2}
                  value={formState.strengths}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, strengths: e.target.value }))
                  }
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="review-improvements"
                >
                  Areas for Improvement
                </label>
                <textarea
                  id="review-improvements"
                  className="form-input"
                  rows={2}
                  value={formState.areas_for_improvement}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      areas_for_improvement: e.target.value,
                    }))
                  }
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="review-comments">
                  Comments
                </label>
                <textarea
                  id="review-comments"
                  className="form-input"
                  rows={2}
                  value={formState.comments}
                  onChange={(e) => setFormState((prev) => ({ ...prev, comments: e.target.value }))}
                  disabled={creating}
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  disabled={creating}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                >
                  {creating ? "Creating…" : "Create Draft Review"}
                </button>
              </div>
            </form>
          </SlideOverDrawer>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            danger
            loading={deleting}
            title="Delete performance review?"
            description={
              deleteTarget
                ? `This will permanently delete the ${deleteTarget.review_period} performance review for ${deleteTarget.employee_name}.`
                : ""
            }
            confirmLabel="Confirm Delete"
            onClose={() => {
              if (!deleting) setDeleteTarget(null);
            }}
            onConfirm={handleConfirmDeleteReview}
          />
        </div>
      )}
    </DashboardLayout>
  );
}
