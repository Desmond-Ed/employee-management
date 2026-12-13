import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
import { SkeletonRows } from "./ui/Skeleton";

export default function DataState({
  loading,
  error,
  isEmpty = false,
  emptyTitle = "No records found",
  emptyMessage = "There is nothing to display right now.",
  emptyAction = null,
  onRetry,
  children,
}) {
  if (loading) {
    return (
      <div role="status" aria-live="polite">
        <SkeletonRows rows={3} />
        <p className="sr-only">Loading…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2.5 px-6 py-10 text-center"
        role="alert"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-200/70">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-slate-900">Something went wrong</p>
        <p className="max-w-md text-xs text-slate-500">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        )}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <Inbox className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
        <p className="max-w-md text-xs text-slate-500">{emptyMessage}</p>
        {emptyAction && <div className="mt-2">{emptyAction}</div>}
      </div>
    );
  }

  return children;
}
