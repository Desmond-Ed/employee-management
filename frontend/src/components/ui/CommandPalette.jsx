import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import {
  Award,
  Bell,
  Building2,
  CalendarDays,
  Clock,
  LayoutDashboard,
  Search,
  ShieldCheck,
  UserCircle,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import api from "../../services/api";
import { unwrapRows } from "../../utils/apiHelpers";

const ROLE_HOME = {
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

export default function CommandPalette({ open, onOpenChange, role }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  const isAdmin = role === "admin";
  const isAdminOrHr = role === "admin" || role === "hr";
  const homePath = ROLE_HOME[role] ?? "/employee";

  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open || !isAdminOrHr) return undefined;
    let cancelled = false;
    setLoadingDirectory(true);

    Promise.allSettled([
      api.get("/employees/", { params: { page_size: 20 } }),
      api.get("/departments/", { params: { page_size: 20 } }),
    ]).then(([empRes, deptRes]) => {
      if (cancelled) return;
      if (empRes.status === "fulfilled") {
        setEmployees(unwrapRows(empRes.value.data));
      }
      if (deptRes.status === "fulfilled") {
        setDepartments(unwrapRows(deptRes.value.data));
      }
      setLoadingDirectory(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, isAdminOrHr]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!open) return null;

  const navRoutes = [
    { to: homePath, label: "Overview", icon: LayoutDashboard },
    { to: "/employees", label: "Employees", icon: Users },
    ...(isAdminOrHr ? [{ to: "/departments", label: "Departments", icon: Building2 }] : []),
    { to: "/attendance", label: "Attendance", icon: Clock },
    { to: "/leaves", label: "Leaves", icon: CalendarDays },
    { to: "/payroll", label: "Payroll", icon: Wallet },
    { to: "/performance", label: "Performance", icon: Award },
    { to: "/notifications", label: "Notifications", icon: Bell },
    { to: "/profile", label: "Profile", icon: UserCircle },
    ...(isAdmin
      ? [
          { to: "/users", label: "Users", icon: UserCog },
          { to: "/audit", label: "Audit Log", icon: ShieldCheck },
        ]
      : []),
  ];

  function handleSelect(path) {
    onOpenChange(false);
    navigate(path);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/40 px-4 pt-[12vh] backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="fixed inset-0"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <Command label="Global Command Palette" className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder={
                isAdminOrHr
                  ? "Jump to page, employee, or department…"
                  : "Jump to workspace page…"
              }
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              autoFocus
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close command palette"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <Command.List className="max-h-80 overflow-y-auto p-2 text-sm">
            <Command.Empty className="py-8 text-center text-xs text-slate-500">
              No matching routes or records found.
            </Command.Empty>

            <Command.Group
              heading="Navigation"
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-slate-400"
            >
              {navRoutes.map((route) => {
                const Icon = route.icon;
                return (
                  <Command.Item
                    key={route.to}
                    value={`${route.label} ${route.to}`}
                    onSelect={() => handleSelect(route.to)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 aria-selected:bg-indigo-50 aria-selected:text-indigo-700"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>{route.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>

            {isAdminOrHr && employees.length > 0 && (
              <Command.Group
                heading="Employees"
                className="mt-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-slate-400"
              >
                {employees.map((emp) => (
                  <Command.Item
                    key={`emp-${emp.id}`}
                    value={`${emp.name} ${emp.employee_code} ${emp.email || ""}`}
                    onSelect={() => handleSelect("/employees")}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-700 aria-selected:bg-indigo-50 aria-selected:text-indigo-700"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate font-medium">{emp.name}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                      {emp.employee_code}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {isAdminOrHr && departments.length > 0 && (
              <Command.Group
                heading="Departments"
                className="mt-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-slate-400"
              >
                {departments.map((dept) => (
                  <Command.Item
                    key={`dept-${dept.id}`}
                    value={`department ${dept.name}`}
                    onSelect={() => handleSelect("/departments")}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-700 aria-selected:bg-indigo-50 aria-selected:text-indigo-700"
                  >
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate font-medium">{dept.name}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {isAdminOrHr && loadingDirectory && (
              <div className="px-3 py-2 text-[11px] text-slate-400">Loading directory…</div>
            )}
          </Command.List>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-400">
            <span>Use ↑↓ to navigate, Enter to select</span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
              ESC
            </kbd>
          </div>
        </Command>
      </div>
    </div>
  );
}
