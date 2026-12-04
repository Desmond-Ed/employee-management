export default function DataState({
  loading,
  error,
  isEmpty = false,
  emptyTitle = "No records found",
  emptyMessage = "There is nothing to display right now.",
  onRetry,
  children,
}) {
  if (loading) {
    return (
      <div className="data-state" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p className="data-state-message">Loading…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="data-state" role="alert">
        <p className="data-state-title">Something went wrong</p>
        <p className="data-state-message">{error}</p>
        {onRetry && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="data-state">
        <p className="data-state-title">{emptyTitle}</p>
        <p className="data-state-message">{emptyMessage}</p>
      </div>
    );
  }

  return children;
}
