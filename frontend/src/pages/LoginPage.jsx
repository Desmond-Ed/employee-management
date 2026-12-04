import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

const ROLE_HOME = {
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="data-state" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="data-state-message">Loading workspace…</p>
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
    <div className="auth-page role-admin">
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-block" style={{ padding: 0, marginBottom: 4 }}>
            <div className="brand-mark" aria-hidden="true">
              E
            </div>
            <div>
              <div className="brand-name">EMS Portal</div>
              <div className="brand-sub">Employee Management System</div>
            </div>
          </div>
          <h1 className="auth-title">Sign in</h1>
          <p className="auth-subtitle">Enter your work credentials to continue.</p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="login-email">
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

          <div className="form-field">
            <label className="form-label" htmlFor="login-password">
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

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
