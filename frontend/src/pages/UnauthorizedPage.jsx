import { useNavigate } from "react-router-dom";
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
    <div className="auth-page role-employee">
      <div className="auth-card">
        <div className="auth-header">
          <span className="badge badge-danger">403 Forbidden</span>
          <h1 className="auth-title">Not authorized</h1>
          <p className="auth-subtitle">
            You don&apos;t have permission to view this workspace
            {user?.email ? ` as ${user.email}` : ""}.
          </p>
        </div>

        <div className="btn-group">
          <button type="button" className="btn btn-primary" onClick={handleBack}>
            {user ? "Back to dashboard" : "Go to sign in"}
          </button>
          {user && (
            <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
