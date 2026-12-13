import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Award,
  Bell,
  Building2,
  CalendarDays,
  Clock,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  UserCircle,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import ChangePasswordModal from "../components/ChangePasswordModal";
import Avatar from "../components/ui/Avatar";
import BrandLogo from "../components/ui/BrandLogo";
import CommandPalette from "../components/ui/CommandPalette";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";

const ROLE_META = {
  admin: {
    label: "Admin",
    className: "role-admin",
    workspaceLabel: "Administration",
    homePath: "/admin",
    pillClass: "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200",
  },
  hr: {
    label: "HR",
    className: "role-hr",
    workspaceLabel: "Human Resources",
    homePath: "/hr",
    pillClass: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  },
  employee: {
    label: "Employee",
    className: "role-employee",
    workspaceLabel: "Self-Service",
    homePath: "/employee",
    pillClass: "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200",
  },
};

export default function DashboardLayout({ title, subtitle, actions, children }) {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const meta = ROLE_META[role] ?? ROLE_META.employee;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(e) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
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
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  isActive ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span
                  className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-indigo-700 ring-1 ring-inset ring-indigo-200"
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
      <div className="flex h-full flex-col justify-between bg-white p-3.5 text-slate-700">
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex items-center justify-between px-1.5 pt-1">
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandLogo size={32} variant="light" className="shadow-xs" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-slate-900">
                  EMS Portal
                </div>
                <div className="truncate text-[11px] text-slate-500">{meta.workspaceLabel}</div>
              </div>
            </div>
            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${meta.pillClass}`}>
                {meta.label}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setCommandOpen(true);
            }}
            aria-label="Open command palette"
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-100/80 hover:text-slate-700"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">Quick search…</span>
            </span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              ⌘K
            </kbd>
          </button>

          <nav
            className="flex-1 space-y-0.5 overflow-y-auto pr-0.5"
            aria-label={isMobile ? "Mobile workspace navigation" : "Workspace navigation"}
          >
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workspace
            </div>
            {renderNavLinks(isMobile ? () => setMobileMenuOpen(false) : undefined)}
          </nav>
        </div>

        <div className="mt-4 space-y-2 border-t border-slate-200 pt-3.5">
          <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
            <Avatar name={displayName} email={user?.email} role={role} size="md" />
            <div className="min-w-0 flex-1">
              {displayName && (
                <div className="truncate text-xs font-semibold text-slate-900">{displayName}</div>
              )}
              <div className="truncate text-xs text-slate-500" title={user?.email || ""}>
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
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Password</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>

          <a
            href="https://github.com/Desmond-Ed/employee-management"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View source on GitHub</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex min-h-screen bg-slate-50 text-slate-900 ${meta.className}`}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-indigo-600 focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Sticky Light Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen border-r border-slate-200">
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
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-slide-in-left relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 shadow-2xl">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-slate-500 sm:text-[13px]">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Quick search"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 lg:hidden"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Search</span>
              </button>
              {actions}
              <span
                className={`hidden items-center rounded-md px-2 py-1 text-xs font-medium sm:inline-flex lg:hidden ${meta.pillClass}`}
              >
                {meta.label}
              </span>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} role={role} />

      {showPasswordModal && (
        <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />
      )}
    </div>
  );
}
