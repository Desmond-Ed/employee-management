import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Plus, RefreshCw, Search, UserCog, X } from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";
import { formatDate } from "../utils/formatters";

const ROLE_OPTIONS = [
  { value: "employee", label: "Employee" },
  { value: "hr", label: "HR" },
  { value: "admin", label: "Admin" },
];

const ROLE_BADGE_CLASS = {
  admin: "bg-teal-50 text-teal-700 ring-teal-200/70",
  hr: "bg-amber-50 text-amber-700 ring-amber-200/70",
  employee: "bg-zinc-100 text-zinc-700 ring-zinc-200/70",
};

const INITIAL_FORM = {
  email: "",
  username: "",
  password: "",
  first_name: "",
  last_name: "",
  role: "employee",
  employee: "",
};

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState(null);

  const [employees, setEmployees] = useState([]);
  const [searchFilter, setSearchFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  // Create user drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);

  // Row updates
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState(null);

  const loadEmployees = useCallback(async () => {
    try {
      const list = await fetchAllPages("/employees/");
      setEmployees(list);
    } catch {
      setEmployees([]);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const params = {};
      if (searchFilter.trim()) params.search = searchFilter.trim();
      if (roleFilter) params.role = roleFilter;

      const response = await api.get("/auth/users/", { params });
      setUsers(unwrapRows(response.data));
    } catch (err) {
      setUsersError(extractApiError(err, "Unable to load users."));
    } finally {
      setUsersLoading(false);
    }
  }, [searchFilter, roleFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function openCreateDrawer() {
    setFormState(INITIAL_FORM);
    setFormError(null);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    if (creating) return;
    setDrawerOpen(false);
    setFormError(null);
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);

    const payload = {
      email: formState.email.trim(),
      username: formState.username.trim(),
      password: formState.password,
      first_name: formState.first_name.trim(),
      last_name: formState.last_name.trim(),
      role: formState.role,
      employee: formState.employee ? Number(formState.employee) : null,
    };

    try {
      await api.post("/auth/users/", payload);
      toast.success(`Created user account ${payload.email}.`);
      setDrawerOpen(false);
      setFormState(INITIAL_FORM);
      await loadUsers();
    } catch (err) {
      setFormError(extractApiError(err, "Unable to create user."));
    } finally {
      setCreating(false);
    }
  }

  async function handlePatchUser(rowId, patchData, successText) {
    setBusyId(rowId);
    setRowError(null);
    try {
      await api.patch(`/auth/users/${rowId}/`, patchData);
      toast.success(successText);
      await loadUsers();
    } catch (err) {
      const msg = extractApiError(err, "Unable to update user account.");
      setRowError(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  function handleRefresh() {
    loadEmployees();
    loadUsers();
  }

  const hasFilters = Boolean(searchFilter.trim() || roleFilter);

  return (
    <DashboardLayout
      title="Users"
      subtitle="Create user accounts, assign roles, link employee profiles, and manage account status."
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={usersLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${usersLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreateDrawer}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create User</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                <UserCog className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">User Accounts</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Update roles, link/unlink employee profiles, or activate/deactivate accounts.
                </p>
              </div>
            </div>
            <span className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs font-medium text-zinc-600">
              {users.length} {users.length === 1 ? "account" : "accounts"}
            </span>
          </div>

          <div className="border-b border-zinc-200/80 bg-zinc-50/50 px-5 py-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-600" htmlFor="users-search">
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="users-search"
                    className="form-input pl-8"
                    type="search"
                    placeholder="Email, username, or name…"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-600"
                  htmlFor="users-role-filter"
                >
                  Role
                </label>
                <select
                  id="users-role-filter"
                  className="form-input"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="">All roles</option>
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {hasFilters && (
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchFilter("");
                      setRoleFilter("");
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 sm:w-auto"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear filters</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {rowError && (
            <div className="border-b border-zinc-100 px-5 py-3">
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{rowError}</span>
              </div>
            </div>
          )}

          <DataState
            loading={usersLoading}
            error={usersError}
            isEmpty={users.length === 0}
            emptyTitle="No users found"
            emptyMessage={
              hasFilters
                ? "No user accounts match the current search or role filter."
                : "No user accounts were returned."
            }
            onRetry={loadUsers}
          >
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Linked Employee</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Joined</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {users.map((row) => {
                  const isSelf = row.id === currentUser?.id;
                  const isBusy = busyId === row.id;
                  const fullName = [row.first_name, row.last_name].filter(Boolean).join(" ");

                  return (
                    <tr
                      key={row.id}
                      className="block space-y-2.5 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={fullName} email={row.email} role={row.role} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-semibold text-zinc-950">
                                {row.email}
                              </span>
                              {isSelf && (
                                <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200/70">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="truncate text-xs text-zinc-500">
                              @{row.username}
                              {fullName ? ` · ${fullName}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Role
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                              ROLE_BADGE_CLASS[row.role] ??
                              "bg-zinc-100 text-zinc-700 ring-zinc-200/70"
                            }`}
                          >
                            {row.role}
                          </span>
                          <select
                            aria-label={`Role for ${row.email}`}
                            className="form-input w-28 py-1 text-xs"
                            value={row.role}
                            disabled={isSelf || isBusy}
                            title={isSelf ? "You cannot change your own role" : undefined}
                            onChange={(e) =>
                              handlePatchUser(
                                row.id,
                                { role: e.target.value },
                                `Updated role for ${row.email} to ${e.target.value}.`,
                              )
                            }
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Employee
                        </span>
                        <select
                          aria-label={`Linked employee for ${row.email}`}
                          className="form-input w-44 py-1 text-xs md:w-48"
                          value={row.employee ? String(row.employee) : ""}
                          disabled={isBusy}
                          onChange={(e) => {
                            const nextEmployee = e.target.value ? Number(e.target.value) : null;
                            handlePatchUser(
                              row.id,
                              { employee: nextEmployee },
                              nextEmployee
                                ? `Linked employee profile to ${row.email}.`
                                : `Unlinked employee profile from ${row.email}.`,
                            );
                          }}
                        >
                          <option value="">Unlinked</option>
                          {row.employee &&
                            !employees.some((emp) => emp.id === row.employee) && (
                              <option value={String(row.employee)}>
                                {row.employee_code
                                  ? `${row.employee_code} — ${row.employee_name || "Linked"}`
                                  : `Employee #${row.employee}`}
                              </option>
                            )}
                          {employees.map((emp) => (
                            <option key={emp.id} value={String(emp.id)}>
                              {emp.employee_code} — {emp.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                            row.is_active
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200/70"
                              : "bg-red-50 text-red-700 ring-red-200/70"
                          }`}
                        >
                          {row.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-500 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Joined
                        </span>
                        <span>{formatDate(row.date_joined)}</span>
                      </td>

                      <td className="flex items-center justify-end border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          title={isSelf ? "You cannot deactivate your own account" : undefined}
                          onClick={() =>
                            handlePatchUser(
                              row.id,
                              { is_active: !row.is_active },
                              row.is_active
                                ? `Deactivated ${row.email}.`
                                : `Activated ${row.email}.`,
                            )
                          }
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                            row.is_active
                              ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                              : "bg-teal-700 text-white hover:bg-teal-800"
                          }`}
                        >
                          {isBusy ? "Saving…" : row.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataState>
        </section>

        <SlideOverDrawer
          open={drawerOpen}
          onClose={closeDrawer}
          title="Create User Account"
          subtitle="Provision a portal login with an assigned role and optional employee profile link."
        >
          <form className="space-y-4" onSubmit={handleCreateUser}>
            {formError && (
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700" htmlFor="user-email">
                Email
              </label>
              <input
                id="user-email"
                className="form-input"
                type="email"
                value={formState.email}
                onChange={(e) => setFormState((prev) => ({ ...prev, email: e.target.value }))}
                required
                disabled={creating}
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="user-username">
                  Username
                </label>
                <input
                  id="user-username"
                  className="form-input"
                  type="text"
                  value={formState.username}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, username: e.target.value }))
                  }
                  required
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="user-password">
                  Password
                </label>
                <input
                  id="user-password"
                  className="form-input"
                  type="password"
                  minLength={8}
                  value={formState.password}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, password: e.target.value }))
                  }
                  required
                  disabled={creating}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="user-first-name"
                >
                  First Name
                </label>
                <input
                  id="user-first-name"
                  className="form-input"
                  type="text"
                  value={formState.first_name}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, first_name: e.target.value }))
                  }
                  disabled={creating}
                />
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="user-last-name"
                >
                  Last Name
                </label>
                <input
                  id="user-last-name"
                  className="form-input"
                  type="text"
                  value={formState.last_name}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, last_name: e.target.value }))
                  }
                  disabled={creating}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700" htmlFor="user-role">
                Role
              </label>
              <select
                id="user-role"
                className="form-input"
                value={formState.role}
                onChange={(e) => setFormState((prev) => ({ ...prev, role: e.target.value }))}
                disabled={creating}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700" htmlFor="user-employee">
                Linked Employee (optional)
              </label>
              <select
                id="user-employee"
                className="form-input"
                value={formState.employee}
                onChange={(e) => setFormState((prev) => ({ ...prev, employee: e.target.value }))}
                disabled={creating}
              >
                <option value="">Unlinked</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={String(emp.id)}>
                    {emp.employee_code} — {emp.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={closeDrawer}
                disabled={creating}
                className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
              >
                {creating ? "Creating…" : "Save User"}
              </button>
            </div>
          </form>
        </SlideOverDrawer>
      </div>
    </DashboardLayout>
  );
}
