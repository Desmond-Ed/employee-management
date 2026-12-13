import { useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "../hooks/useAuth";

const ROLE_HOME = {
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

export default function UnauthorizedPage() {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();

  function handleBack() {
    navigate(ROLE_HOME[role] ?? "/login", { replace: true });
  }

  function handleSignOut() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/70">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200/70">
              403 Forbidden
            </span>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">Not authorized</h1>
            <p className="text-xs leading-relaxed text-slate-500">
              You don&apos;t have permission to view this workspace
              {user?.email ? ` as ${user.email}` : ""}.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{user ? "Back to dashboard" : "Go to sign in"}</span>
          </button>
          {user && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
