import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";

const ROLE_META = {
  admin: {
    label: "Admin",
    className: "role-admin",
    workspaceLabel: "Administration",
    homePath: "/admin",
  },
  hr: {
    label: "HR",
    className: "role-hr",
    workspaceLabel: "Human Resources",
    homePath: "/hr",
  },
  employee: {
    label: "Employee",
    className: "role-employee",
    workspaceLabel: "Self-Service",
    homePath: "/employee",
  },
};

export default function DashboardLayout({ title, subtitle, actions, children }) {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const meta = ROLE_META[role] ?? ROLE_META.employee;

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;

    async function loadUnreadCount() {
      try {
        const response = await api.get("/notifications/unread-count/");
        const count = response.data?.unread_count;
        if (!cancelled && typeof count === "number") {
          setUnreadCount(count);
        }
      } catch {
        // Non-fatal: keep shell navigation responsive if unread count fails.
      }
    }

    loadUnreadCount();
    return () => {
      cancelled = true;
    };
  }, [user, location.pathname]);

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const isAdmin = role === "admin";
  const isAdminOrHr = role === "admin" || role === "hr";

  const navItems = [
    { to: meta.homePath, label: "Overview", end: true },
    { to: "/employees", label: "Employees" },
    ...(isAdminOrHr ? [{ to: "/departments", label: "Departments" }] : []),
    { to: "/attendance", label: "Attendance" },
    { to: "/leaves", label: "Leaves" },
    { to: "/payroll", label: "Payroll" },
    { to: "/performance", label: "Performance" },
    { to: "/notifications", label: "Notifications", badge: unreadCount },
    { to: "/profile", label: "Profile" },
    ...(isAdmin
      ? [
          { to: "/users", label: "Users" },
          { to: "/audit", label: "Audit Log" },
        ]
      : []),
  ];

  function renderNavLinks() {
    return navItems.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={Boolean(item.end)}
        className={({ isActive }) => `nav-item${isActive ? " is-active" : ""}`}
      >
        <span>{item.label}</span>
        {typeof item.badge === "number" && item.badge > 0 && (
          <span className="badge badge-accent font-mono" aria-label={`${item.badge} unread`}>
            {item.badge}
          </span>
        )}
      </NavLink>
    ));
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
          {renderNavLinks()}
        </nav>

        <div className="sidebar-footer">
          <div className="user-meta">
            <span className="badge badge-accent">{meta.label}</span>
            {(user?.first_name || user?.last_name) && (
              <span className="user-email" style={{ fontWeight: 600 }}>
                {[user?.first_name, user?.last_name].filter(Boolean).join(" ")}
              </span>
            )}
            <span className="user-email" title={user?.email || ""}>
              {user?.email || "Signed in"}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowPasswordModal(true)}
          >
            Change password
          </button>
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

        <nav className="mobile-nav" aria-label="Mobile workspace navigation">
          {renderNavLinks()}
        </nav>

        <main className="app-main">{children}</main>
      </div>
      {showPasswordModal && (
        <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />
      )}
    </div>
  );
}
