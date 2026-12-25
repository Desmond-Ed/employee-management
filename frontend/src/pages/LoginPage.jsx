import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  Loader2,
  Lock,
  Server,
  ShieldCheck,
} from "lucide-react";
import BrandLogo from "../components/ui/BrandLogo";
import { useAuth } from "../hooks/useAuth";

const ROLE_HOME = {
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

const GITHUB_REPO_URL = "https://github.com/Desmond-Ed/employee-management";

const HIGHLIGHTS = [
  "Role-scoped workspaces for Admin, HR, and Employees",
  "Atomic leave balances and batched payroll workflows",
  "Full audit trail with instant CSV & PDF exports",
];

const DEMO_ACCOUNTS = [
  {
    role: "Admin",
    email: "admin@ems.local",
    password: "DemoPassword#2026",
    scope: "Org KPIs, user roles & audit diff",
    badgeClass: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    activeClass: "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30",
  },
  {
    role: "HR",
    email: "hr@ems.local",
    password: "DemoPassword#2026",
    scope: "People directory, leaves & payroll",
    badgeClass: "bg-amber-50 text-amber-700 ring-amber-200",
    activeClass: "border-amber-500 bg-amber-50/60 ring-1 ring-amber-500/30",
  },
  {
    role: "Employee",
    email: "employee@ems.local",
    password: "DemoPassword#2026",
    scope: "Self-service check-in, PTO & slips",
    badgeClass: "bg-slate-100 text-slate-700 ring-slate-200",
    activeClass: "border-slate-500 bg-slate-100/80 ring-1 ring-slate-400/30",
  },
];

function classifyLoginError(err) {
  const status = err?.response?.status;
  if (typeof status === "number" && status >= 500) {
    return "The backend server is still waking up or temporarily unavailable. Please wait a few seconds and try again.";
  }
  const isNetworkError =
    err?.code === "ERR_NETWORK" ||
    err?.code === "ECONNABORTED" ||
    (Boolean(err?.request) && !err?.response);
  if (isNetworkError) {
    return "Unable to reach the server; it may still be waking up on free-tier hosting. Please try again in a few seconds.";
  }
  return "Invalid email or password.";
}

function getHealthUrl() {
  const apiUrl = import.meta.env.VITE_API_URL;
  if (!apiUrl) return null;
  try {
    return new URL("/health/", apiUrl).toString();
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [serverStatus, setServerStatus] = useState("idle"); // "idle" | "waking" | "ready" | "unreachable"
  const [wakeAttempt, setWakeAttempt] = useState(0);
  const [error, setError] = useState(null);
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";

  // Proactively wake up the free-tier backend when the login screen loads.
  useEffect(() => {
    if (import.meta.env.VITEST) return undefined;
    const healthUrl = getHealthUrl();
    if (!healthUrl) return undefined;

    const controller = new AbortController();
    let settled = false;

    const slowTimer = setTimeout(() => {
      if (!settled) setServerStatus("waking");
    }, 1500);

    const abortTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        controller.abort();
        setServerStatus("unreachable");
      }
    }, 35000);

    fetch(healthUrl, { method: "GET", mode: "cors", signal: controller.signal })
      .then((res) => {
        if (settled) return;
        settled = true;
        clearTimeout(slowTimer);
        clearTimeout(abortTimer);
        setServerStatus(res.ok ? "ready" : "unreachable");
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(slowTimer);
        clearTimeout(abortTimer);
        setServerStatus("unreachable");
      });

    return () => {
      settled = true;
      clearTimeout(slowTimer);
      clearTimeout(abortTimer);
      controller.abort();
    };
  }, [wakeAttempt]);

  // Track elapsed seconds while signing in so cold starts show explicit progress.
  useEffect(() => {
    if (!submitting) {
      setElapsedSeconds(0);
      return undefined;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [submitting]);

  function handleDemoFill(account) {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div
          className="flex flex-col items-center gap-3 text-slate-500"
          role="status"
          aria-live="polite"
        >
          <div
            className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
            aria-hidden="true"
          />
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
      // Role decides the destination; the user never picks it.
      navigate(ROLE_HOME[me.role] ?? "/unauthorized", { replace: true });
    } catch (err) {
      setError(classifyLoginError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const isColdStartWait = submitting && elapsedSeconds >= 2;
  const selectedDemoRole = DEMO_ACCOUNTS.find((acc) => acc.email === email)?.role ?? null;

  return (
    <div className="grid min-h-screen grid-cols-1 bg-slate-50 lg:grid-cols-2">
      {/* Left Brand Panel (Desktop) */}
      <aside className="hidden flex-col justify-between border-r border-slate-200 bg-white p-10 text-slate-900 lg:flex xl:p-14">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} variant="light" className="shadow-sm" />
            <div>
              <div className="text-base font-semibold tracking-tight text-slate-900">EMS Portal</div>
              <div className="text-xs text-slate-500">Employee Management System</div>
            </div>
          </div>
          {serverStatus === "ready" && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700"
              role="status"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Server ready
            </span>
          )}
          {serverStatus === "waking" && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
              role="status"
            >
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Waking server…
            </span>
          )}
          {serverStatus === "unreachable" && (
            <button
              type="button"
              onClick={() => {
                setServerStatus("waking");
                setWakeAttempt((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 transition-colors hover:bg-rose-100"
            >
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              API slow/offline · Retry
            </button>
          )}
        </div>

        <div className="max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Unified Workforce Operations</span>
          </div>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-slate-900">
            People, attendance, leave, and payroll in one workspace.
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Sign in with your organization account. Your workspace and permissions are automatically
            tailored to your assigned role.
          </p>
          <ul className="space-y-3 pt-2">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>JWT-authenticated session with automatic token rotation</span>
          </div>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-indigo-600"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>GitHub Source</span>
          </a>
        </div>
      </aside>

      {/* Right Sign-In Form */}
      <main className="flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md space-y-5">
          {/* Mobile Brand Header & Context */}
          <div className="space-y-2 lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <BrandLogo size={32} variant="light" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">EMS Portal</div>
                  <div className="text-xs text-slate-500">Employee Management System</div>
                </div>
              </div>
              {serverStatus === "waking" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Waking…
                </span>
              )}
              {serverStatus === "ready" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Ready
                </span>
              )}
              {serverStatus === "unreachable" && (
                <button
                  type="button"
                  onClick={() => {
                    setServerStatus("waking");
                    setWakeAttempt((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                >
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  Retry API
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Role-scoped HRIS for people directory, attendance, leave approvals, and payroll.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="mb-6 space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">Sign in</h1>
              <p className="text-xs text-slate-500">
                Enter your work credentials to continue. Your role is assigned by the server.
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit}>
              {error && (
                <div
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {isColdStartWait && (
                <div
                  className="flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-2.5 text-xs text-indigo-900"
                  role="status"
                  aria-live="polite"
                >
                  <Server className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      Waking up the backend server…{" "}
                      <span className="font-mono font-normal tabular-nums text-indigo-700">
                        ({elapsedSeconds}s)
                      </span>
                    </p>
                    <p className="text-[11px] leading-relaxed text-indigo-800/90">
                      {elapsedSeconds < 12
                        ? "Free-tier Render instances spin down when idle and usually take 15–30 seconds on the first request."
                        : "Almost there: establishing the database connection and verifying your session."}
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="login-email">
                  Email
                </label>
                <input
                  id="login-email"
                  name="email"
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
                <label
                  className="block text-xs font-medium text-slate-700"
                  htmlFor="login-password"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    className="form-input pr-10"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute top-1/2 right-1.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-65"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>
                  {isColdStartWait
                    ? `Waking server… (${elapsedSeconds}s)`
                    : submitting
                      ? "Signing in…"
                      : "Sign in"}
                </span>
                {!submitting && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            </form>
          </div>

          {isDemoMode && (
            <section
              aria-label="Demo quick-fill accounts"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-900">Demo Accounts</span>
                  <p className="text-[11px] text-slate-500">
                    Select a persona to autofill credentials, then sign in.
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  One-click fill
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DEMO_ACCOUNTS.map((account) => {
                  const isSelected = selectedDemoRole === account.role;
                  return (
                    <button
                      key={account.role}
                      type="button"
                      onClick={() => handleDemoFill(account)}
                      disabled={submitting}
                      aria-pressed={isSelected}
                      className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors disabled:opacity-55 ${
                        isSelected
                          ? account.activeClass
                          : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/40"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${account.badgeClass}`}
                        >
                          {account.role}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" aria-hidden="true" />
                        )}
                      </div>
                      <span className="mt-1.5 block text-[11px] leading-snug text-slate-600">
                        {account.scope}
                      </span>
                      <span className="mt-1 block w-full truncate font-mono text-[10px] text-slate-400">
                        {account.email}
                      </span>
                    </button>
                  );
                })}
              </div>

              {serverStatus === "waking" && (
                <p className="mt-2.5 text-[11px] text-amber-700">
                  Demo API is waking up on Render free tier; first sign-in may take ~20–30s.
                </p>
              )}
            </section>
          )}

          <div className="flex items-center justify-between px-1 text-[11px] text-slate-500 lg:hidden">
            <span>JWT-authenticated session</span>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-indigo-600"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
