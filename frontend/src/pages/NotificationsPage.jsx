import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";

const TYPE_BADGE_CLASS = {
  leave_applied: "badge-accent",
  leave_approved: "badge-success",
  leave_rejected: "badge-danger",
  payroll_processed: "badge-success",
  performance_review: "badge-warning",
};

function unwrapRows(data) {
  return Array.isArray(data) ? data : (data?.results ?? []);
}

function extractApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data === "string") return data;
  return fallback;
}

function formatTimestamp(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString();
}

function formatTypeLabel(type) {
  if (!type) return "notification";
  return type.replaceAll("_", " ");
}

export default function NotificationsPage() {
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
      await loadNotifications(unreadOnly);
    } catch (err) {
      setActionError(extractApiError(err, "Unable to mark notification as read."));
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
      setActionSuccess(
        typeof count === "number"
          ? `Marked ${count} notification${count === 1 ? "" : "s"} as read.`
          : "All notifications marked as read."
      );
      await loadNotifications(unreadOnly);
    } catch (err) {
      setActionError(extractApiError(err, "Unable to mark all notifications as read."));
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <DashboardLayout
      title="Notifications"
      subtitle="Personal alerts for leave updates, payroll processing, and performance reviews."
      actions={
        <div className="btn-group">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleMarkAllRead}
            disabled={markingAll || loading}
          >
            {markingAll ? "Marking…" : "Mark all read"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadNotifications(unreadOnly)}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      }
    >
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Inbox</h2>
            <p className="card-subtitle">
              {unreadOnly ? "Showing unread notifications only." : "Showing all notifications."}
            </p>
          </div>
          <div className="btn-group">
            <button
              type="button"
              className={`btn btn-sm ${!unreadOnly ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setUnreadOnly(false)}
            >
              All
            </button>
            <button
              type="button"
              className={`btn btn-sm ${unreadOnly ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setUnreadOnly(true)}
            >
              Unread Only
            </button>
          </div>
        </div>

        {(actionError || actionSuccess) && (
          <div className="card-body" style={{ paddingBottom: 0 }}>
            {actionError && (
              <div className="alert alert-error" role="alert">
                {actionError}
              </div>
            )}
            {actionSuccess && (
              <div className="alert alert-success" role="status">
                {actionSuccess}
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
          <div className="table-wrap">
            <table className="ems-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Message</th>
                  <th>Status</th>
                  <th>Received</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {notifications.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span
                        className={`badge ${TYPE_BADGE_CLASS[item.notification_type] ?? "badge-neutral"}`}
                      >
                        {formatTypeLabel(item.notification_type)}
                      </span>
                    </td>
                    <td style={{ fontWeight: item.is_read ? 400 : 600 }}>{item.message}</td>
                    <td>
                      <span className={`badge ${item.is_read ? "badge-neutral" : "badge-warning"}`}>
                        {item.is_read ? "Read" : "Unread"}
                      </span>
                    </td>
                    <td className="font-mono" style={{ fontSize: 12.5 }}>
                      {formatTimestamp(item.created_at)}
                    </td>
                    <td>
                      {!item.is_read ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === item.id}
                          onClick={() => handleMarkRead(item.id)}
                        >
                          {busyId === item.id ? "Marking…" : "Mark read"}
                        </button>
                      ) : (
                        <span style={{ color: "var(--ink-muted)", fontSize: 12.5 }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataState>
      </section>
    </DashboardLayout>
  );
}
