import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

/**
 * Gates a route behind authentication, and optionally a set of allowed
 * roles. Role comes only from AuthContext (sourced from the JWT / /me/
 * endpoint) — there is no role prop a caller can pass to bypass this.
 */
export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="data-state" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="data-state-message">Verifying session…</p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
