import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Award,
  Bell,
  Building2,
  CalendarDays,
  Clock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserCircle,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import ChangePasswordModal from "../components/ChangePasswordModal";
import Avatar from "../components/ui/Avatar";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";

const ROLE_META = {
  admin: {
    label: "Admin",
    className: "role-admin",
    workspaceLabel: "Administration",
    homePath: "/admin",
    pillClass: "bg-teal-500/15 text-teal-300 ring-1 ring-inset ring-teal-400/25",
  },
  hr: {
    label: "HR",
    className: "role-hr",
    workspaceLabel: "Human Resources",
    homePath: "/hr",
    pillClass: "bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/25",
  },
  employee: {
    label: "Employee",
    className: "role-employee",
    workspaceLabel: "Self-Service",
    homePath: "/employee",
    pillClass: "bg-zinc-700/80 text-zinc-200 ring-1 ring-inset ring-zinc-600",
  },
};

export default function DashboardLayout({ title, subtitle, actions, children }) {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const meta = ROLE_META[role] ?? ROLE_META.employee;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    function handleKeyDown(e) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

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
  const displayName = [user?.first_name, user?.last_name].filter(Boolean).join(" ");

  const navItems = [
    { to: meta.homePath, label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/employees", label: "Employees", icon: Users },
    ...(isAdminOrHr ? [{ to: "/departments", label: "Departments", icon: Building2 }] : []),
    { to: "/attendance", label: "Attendance", icon: Clock },
    { to: "/leaves", label: "Leaves", icon: CalendarDays },
    { to: "/payroll", label: "Payroll", icon: Wallet },
    { to: "/performance", label: "Performance", icon: Award },
    { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
    { to: "/profile", label: "Profile", icon: UserCircle },
    ...(isAdmin
      ? [
          { to: "/users", label: "Users", icon: UserCog },
          { to: "/audit", label: "Audit Log", icon: ShieldCheck },
        ]
      : []),
  ];

  function renderNavLinks(onNavigate) {
    return navItems.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={Boolean(item.end)}
          onClick={onNavigate}
          className={({ isActive }) =>
            `group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
              isActive
                ? "bg-zinc-800/90 text-white shadow-xs"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  isActive ? "text-teal-400" : "text-zinc-500 group-hover:text-zinc-300"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span
                  className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-teal-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-300"
                  aria-label={`${item.badge} unread`}
                >
                  {item.badge}
                </span>
              )}
            </>
          )}
        </NavLink>
      );
    });
  }

  function renderSidebarContent(isMobile = false) {
    return (
      <div className="flex h-full flex-col justify-between bg-zinc-950 p-3.5 text-zinc-300">
        <div className="flex min-h-0 flex-1 flex-col gap-5">
          <div className="flex items-center justify-between px-1.5 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-teal-400 to-teal-600 font-semibold text-sm text-zinc-950 shadow-xs"
                aria-hidden="true"
              >
                E
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-white">
                  EMS Portal
                </div>
                <div className="truncate text-[11px] text-zinc-500">{meta.workspaceLabel}</div>
              </div>
            </div>
            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${meta.pillClass}`}>
                {meta.label}
              </span>
            )}
          </div>

          <nav
            className="flex-1 space-y-0.5 overflow-y-auto pr-0.5"
            aria-label={isMobile ? "Mobile workspace navigation" : "Workspace navigation"}
          >
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Workspace
            </div>
            {renderNavLinks(isMobile ? () => setMobileMenuOpen(false) : undefined)}
          </nav>
        </div>

        <div className="mt-4 space-y-2 border-t border-zinc-800/80 pt-3.5">
          <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
            <Avatar name={displayName} email={user?.email} role={role} dark size="md" />
            <div className="min-w-0 flex-1">
              {displayName && (
                <div className="truncate text-xs font-semibold text-zinc-100">{displayName}</div>
              )}
              <div
                className="truncate text-xs text-zinc-400"
                title={user?.email || ""}
              >
                {user?.email || "Signed in"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowPasswordModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Password</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-[#fafafa] text-zinc-950 flex ${meta.className}`}>
      {/* Desktop Sticky Dark Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen border-r border-zinc-800/80">
          {renderSidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-slide-in-left relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-zinc-200/90 bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                className="inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white p-2 text-zinc-700 hover:bg-zinc-50 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold tracking-tight text-zinc-950 sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-zinc-500 sm:text-[13px]">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {actions}
              <span
                className="hidden sm:inline-flex lg:hidden items-center rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700"
              >
                {meta.label}
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {showPasswordModal && (
        <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />
      )}
    </div>
  );
}
