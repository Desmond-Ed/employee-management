import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

const ROLE_META = {
  admin: {
    label: "Admin",
    className: "role-admin",
    workspaceLabel: "Administration",
    navLabel: "Admin Overview",
  },
  hr: {
    label: "HR",
    className: "role-hr",
    workspaceLabel: "Human Resources",
    navLabel: "HR Overview",
  },
  employee: {
    label: "Employee",
    className: "role-employee",
    workspaceLabel: "Self-Service",
    navLabel: "My Workspace",
  },
};

export default function DashboardLayout({ title, subtitle, actions, children }) {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const meta = ROLE_META[role] ?? ROLE_META.employee;

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className={`app-shell ${meta.className}`}>
      <aside className="app-sidebar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            E
          </div>
          <div>
            <div className="brand-name">EMS Portal</div>
            <div className="brand-sub">{meta.workspaceLabel}</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Workspace navigation">
          <div className="nav-section-label">Workspace</div>
          <div className="nav-item is-active">
            <span>{meta.navLabel}</span>
            <span className="badge badge-accent">{meta.label}</span>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="user-meta">
            <span className="badge badge-accent">{meta.label}</span>
            <span className="user-email" title={user?.email || ""}>
              {user?.email || "Signed in"}
            </span>
          </div>
          <button type="button" className="btn btn-secondary" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <div className="app-content-col">
        <header className="app-topbar">
          <div>
            <h1 className="topbar-title">{title}</h1>
            {subtitle && <p className="topbar-subtitle">{subtitle}</p>}
          </div>

          <div className="topbar-actions">
            {actions}
            <div className="topbar-mobile-user">
              <span className="badge badge-accent">{meta.label}</span>
              <span className="user-email">{user?.email}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          </div>
        </header>

        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
