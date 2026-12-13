import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { ToastContext } from "./toastContext";

const VARIANT_STYLES = {
  success: {
    icon: CheckCircle2,
    iconClass: "text-emerald-400",
  },
  error: {
    icon: AlertCircle,
    iconClass: "text-rose-400",
  },
  info: {
    icon: Info,
    iconClass: "text-indigo-400",
  },
};

export function ToastProvider({ children, defaultDuration = 4000 }) {
  const [toasts, setToasts] = useState([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message, options = {}) => {
      const id = nextIdRef.current++;
      const variant = options.variant || "info";
      const duration = options.duration ?? defaultDuration;

      setToasts((prev) => [...prev, { id, message, variant }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [defaultDuration, dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const api = useMemo(
    () => ({
      toast: addToast,
      success: (message, options) => addToast(message, { ...options, variant: "success" }),
      error: (message, options) => addToast(message, { ...options, variant: "error" }),
      info: (message, options) => addToast(message, { ...options, variant: "info" }),
      dismiss: dismissToast,
    }),
    [addToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant] ?? VARIANT_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role={item.variant === "error" ? "alert" : "status"}
              className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-slate-100 shadow-xl"
            >
              <Icon className={`h-4 w-4 shrink-0 ${style.iconClass}`} aria-hidden="true" />
              <span className="flex-1 leading-snug">{item.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
