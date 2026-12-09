import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Bell, CheckCheck, CheckCircle2, RefreshCw } from "lucide-react";
import DataState from "../components/DataState";
import { useToast } from "../components/ui/useToast";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, unwrapRows } from "../utils/apiHelpers";
import { formatTimestamp } from "../utils/formatters";

const TYPE_BADGE_CLASS = {
  leave_applied: "bg-teal-50 text-teal-700 ring-teal-200/70",
  leave_approved: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  leave_rejected: "bg-red-50 text-red-700 ring-red-200/70",
  payroll_processed: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  performance_review: "bg-amber-50 text-amber-700 ring-amber-200/70",
};

function formatTypeLabel(type) {
  if (!type) return "notification";
  return type.replaceAll("_", " ");
}

export default function NotificationsPage() {
  const toast = useToast();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);

  const loadNotifications = useCallback(async (onlyUnread) => {
    setLoading(true);
    setError(null);
    try {
      const params = onlyUnread ? { is_read: "false" } : {};
      const response = await api.get("/notifications/", { params });
      setNotifications(unwrapRows(response.data));
    } catch (err) {
      setError(extractApiError(err, "Unable to load notifications."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications(unreadOnly);
  }, [unreadOnly, loadNotifications]);

  async function handleMarkRead(id) {
    setBusyId(id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await api.patch(`/notifications/${id}/mark-read/`);
      toast.success("Notification marked as read.");
      await loadNotifications(unreadOnly);
    } catch (err) {
      const msg = extractApiError(err, "Unable to mark notification as read.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const response = await api.patch("/notifications/mark-all-read/");
      const count = response.data?.marked_read;
      const msg =
        typeof count === "number"
          ? `Marked ${count} notification${count === 1 ? "" : "s"} as read.`
          : "All notifications marked as read.";
      setActionSuccess(msg);
      toast.success(msg);
      await loadNotifications(unreadOnly);
    } catch (err) {
      const msg = extractApiError(err, "Unable to mark all notifications as read.");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <DashboardLayout
      title="Notifications"
      subtitle="Personal alerts for leave updates, payroll processing, and performance reviews."
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={markingAll || loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800 disabled:opacity-55"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{markingAll ? "Marking…" : "Mark all read"}</span>
          </button>
          <button
            type="button"
            onClick={() => loadNotifications(unreadOnly)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-zinc-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/70">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">Inbox</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                {unreadOnly ? "Showing unread notifications only." : "Showing all notifications."}
              </p>
            </div>
          </div>

          <div
            className="inline-flex w-fit rounded-lg border border-zinc-200 bg-zinc-50 p-1"
            role="group"
            aria-label="Notification filter"
          >
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                !unreadOnly
                  ? "bg-white text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                unreadOnly
                  ? "bg-white text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              Unread Only
            </button>
          </div>
        </div>

        {(actionError || actionSuccess) && (
          <div className="border-b border-zinc-100 px-5 py-3">
            {actionError && (
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}
            {actionSuccess && (
              <div
                className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionSuccess}</span>
              </div>
            )}
          </div>
        )}

        <DataState
          loading={loading}
          error={error}
          isEmpty={notifications.length === 0}
          emptyTitle={unreadOnly ? "No unread notifications" : "No notifications yet"}
          emptyMessage={
            unreadOnly
              ? "You have read all of your notifications."
              : "System alerts and updates will appear here."
          }
          onRetry={() => loadNotifications(unreadOnly)}
        >
          <table className="block w-full text-left text-[13px] md:table">
            <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
              <tr>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Message</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Received</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
              {notifications.map((item) => (
                <tr
                  key={item.id}
                  className={`block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0 ${
                    !item.is_read ? "bg-teal-50/20" : ""
                  }`}
                >
                  <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                      Type
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                        TYPE_BADGE_CLASS[item.notification_type] ??
                        "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                      }`}
                    >
                      {formatTypeLabel(item.notification_type)}
                    </span>
                  </td>
                  <td
                    className={`block py-0.5 md:table-cell md:px-5 md:py-3 ${
                      item.is_read ? "text-zinc-600" : "font-semibold text-zinc-950"
                    }`}
                  >
                    {item.message}
                  </td>
                  <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                      Status
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                        item.is_read
                          ? "bg-zinc-100 text-zinc-600 ring-zinc-200/70"
                          : "bg-amber-50 text-amber-700 ring-amber-200/70"
                      }`}
                    >
                      {item.is_read ? "Read" : "Unread"}
                    </span>
                  </td>
                  <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-500 md:table-cell md:px-5 md:py-3">
                    <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                      Received
                    </span>
                    <span>{formatTimestamp(item.created_at)}</span>
                  </td>
                  <td className="flex items-center justify-end border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                    {!item.is_read ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                        className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
                      >
                        {busyId === item.id ? "Marking…" : "Mark read"}
                      </button>
                    ) : (
                      <span className="text-xs text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataState>
      </section>
    </DashboardLayout>
  );
}
