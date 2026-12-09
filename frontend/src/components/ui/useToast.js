import { useContext } from "react";
import { ToastContext } from "./toastContext";

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: () => 0,
      success: () => 0,
      error: () => 0,
      info: () => 0,
      dismiss: () => {},
    };
  }
  return ctx;
}
