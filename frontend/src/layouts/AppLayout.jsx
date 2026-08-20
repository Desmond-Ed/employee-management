import { useAuth } from "../context/AuthContext";

const ROLE_LABEL = {
  admin: "Admin",
  hr: "HR",
  employee: "Employee",
};

/**
 * Shared shell for every dashboard: sidebar with the role tab (the
 * project's one deliberate signature element — see index.css) + user
 * identity + logout, and a main content column. Dashboards render
 * their own <PageHeader> inside this via `roleClass`/`roleLabel` props
 * so the tab color/label is always driven by the actual authenticated
 * role, never hardcoded per-dashboard — same "role comes from the
 * account" principle the backend enforces, made visible here.
 */
export default function AppLayout({ roleClass, children }) {
  const { user, logout } = useAuth();
  const roleLabel = ROLE_LABEL[roleClass] ?? roleClass;
  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username || user?.email;

  return (
    <div className={`app-shell role-${roleClass}`}>
      <aside className="app-sidebar">
        <div className="app-wordmark">
          EM<span>S</span>
        </div>
        <div className="app-tagline">Employee Management</div>
        <span className="role-tab">{roleLabel} workspace</span>

        <div className="sidebar-identity">
          <div className="name">{displayName}</div>
          <div className="email">{user?.email}</div>
          <button className="logout-btn" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="app-main">{children}</main>
    </div>
  );
}

export function PageHeader({ roleClass, title }) {
  const roleLabel = ROLE_LABEL[roleClass] ?? roleClass;
  return (
    <div className="page-header">
      <h1>{title}</h1>
      <span className="role-tab">{roleLabel}</span>
    </div>
  );
}
