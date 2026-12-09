import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { useAuth } from "../hooks/useAuth";

const ROLE_HOME = {
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

const HIGHLIGHTS = [
  "Role-scoped workspaces for Admin, HR, and Employees",
  "Atomic leave balances and batched payroll workflows",
  "Full audit trail with instant CSV & PDF exports",
];

const DEMO_ACCOUNTS = [
  { role: "Admin", email: "admin@ems.local", password: "DemoPassword#2026" },
  { role: "HR", email: "hr@ems.local", password: "DemoPassword#2026" },
  { role: "Employee", email: "employee@ems.local", password: "DemoPassword#2026" },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";

  function handleDemoFill(account) {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-500" role="status" aria-live="polite">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-teal-600" aria-hidden="true" />
          <p className="text-sm">Loading workspace…</p>
        </div>
      </div>
    );
  }

  if (user) {
    return <Navigate to={ROLE_HOME[user.role] ?? "/unauthorized"} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const me = await login(email, password);
      // Role decides the destination — the user never picks it.
      navigate(ROLE_HOME[me.role] ?? "/unauthorized", { replace: true });
    } catch {
      setError("Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-zinc-50 lg:grid-cols-2">
      {/* Left Brand Panel (Desktop) */}
      <div className="hidden flex-col justify-between bg-zinc-950 p-10 text-zinc-100 lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 text-base font-bold text-zinc-950 shadow-sm"
            aria-hidden="true"
          >
            E
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight text-white">EMS Portal</div>
            <div className="text-xs text-zinc-400">Employee Management System</div>
          </div>
        </div>

        <div className="max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/90 px-3 py-1 text-xs font-medium text-teal-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Unified Workforce Operations</span>
          </div>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">
            People, attendance, leave, and payroll in one workspace.
          </h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            Sign in with your organization account. Your workspace and permissions are automatically
            tailored to your assigned role.
          </p>
          <ul className="space-y-3 pt-2">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-zinc-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>JWT-authenticated session with automatic token rotation</span>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-teal-400 to-teal-600 text-sm font-bold text-zinc-950"
              aria-hidden="true"
            >
              E
            </div>
            <div>
              <div className="text-sm font-semibold text-zinc-950">EMS Portal</div>
              <div className="text-xs text-zinc-500">Employee Management System</div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/90 bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-6 space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-zinc-950">Sign in</h1>
              <p className="text-xs text-zinc-500">Enter your work credentials to continue.</p>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit}>
              {error && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="login-email">
                  Email
                </label>
                <input
                  id="login-email"
                  className="form-input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  className="form-input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <span>{submitting ? "Signing in…" : "Sign in"}</span>
                {!submitting && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            </form>
          </div>

          {isDemoMode && (
            <div className="rounded-xl border border-zinc-200/90 bg-white/80 p-4 shadow-xs">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-900">Demo Accounts</span>
                <span className="text-[11px] text-zinc-400">One-click fill</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.role}
                    type="button"
                    onClick={() => handleDemoFill(account)}
                    disabled={submitting}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-center transition-colors hover:border-teal-300 hover:bg-teal-50/50 disabled:opacity-55"
                  >
                    <span className="block text-xs font-semibold text-zinc-900">
                      {account.role}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] text-zinc-500">
                      {account.email}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
