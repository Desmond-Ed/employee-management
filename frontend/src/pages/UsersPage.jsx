import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";

const ROLE_OPTIONS = [
  { value: "employee", label: "Employee" },
  { value: "hr", label: "HR" },
  { value: "admin", label: "Admin" },
];

const ROLE_BADGE_CLASS = {
  admin: "badge-accent",
  hr: "badge-warning",
  employee: "badge-neutral",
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

function formatDate(isoString) {
  if (!isoString) return "—";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleDateString();
}

export default function UsersPage() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState(null);

  const [employees, setEmployees] = useState([]);
  const [searchFilter, setSearchFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  // Create user form
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  // Row updates
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState(null);
  const [rowSuccess, setRowSuccess] = useState(null);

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

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);
    setFormSuccess(null);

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
      setFormSuccess(`Created user account ${payload.email}.`);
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
    setRowSuccess(null);
    try {
      await api.patch(`/auth/users/${rowId}/`, patchData);
      setRowSuccess(successText);
      await loadUsers();
    } catch (err) {
      setRowError(extractApiError(err, "Unable to update user account."));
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
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={usersLoading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Create User Account</h2>
              <p className="card-subtitle">
                Provision a portal login with an assigned role and optional employee profile link.
              </p>
            </div>
          </div>

          <div className="card-body">
            <form className="form-stack" onSubmit={handleCreateUser}>
              {formError && (
                <div className="alert alert-error" role="alert">
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div className="alert alert-success" role="status">
                  {formSuccess}
                </div>
              )}

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="user-email">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-username">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-password">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-first-name">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-last-name">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-role">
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

                <div className="form-field">
                  <label className="form-label" htmlFor="user-employee">
                    Linked Employee (optional)
                  </label>
                  <select
                    id="user-employee"
                    className="form-input"
                    value={formState.employee}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, employee: e.target.value }))
                    }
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
              </div>

              <div>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? "Creating…" : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">User Accounts</h2>
              <p className="card-subtitle">
                Update roles, link/unlink employee profiles, or activate/deactivate accounts.
              </p>
            </div>
          </div>

          <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="filter-bar">
              <div className="form-field">
                <label className="form-label" htmlFor="users-search">
                  Search
                </label>
                <input
                  id="users-search"
                  className="form-input"
                  type="search"
                  placeholder="Email, username, or name…"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="users-role-filter">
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
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSearchFilter("");
                    setRoleFilter("");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {(rowError || rowSuccess) && (
            <div className="card-body" style={{ paddingBottom: 0 }}>
              {rowError && (
                <div className="alert alert-error" role="alert">
                  {rowError}
                </div>
              )}
              {rowSuccess && (
                <div className="alert alert-success" role="status">
                  {rowSuccess}
                </div>
              )}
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
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Linked Employee</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((row) => {
                    const isSelf = row.id === currentUser?.id;
                    const isBusy = busyId === row.id;
                    const fullName = [row.first_name, row.last_name].filter(Boolean).join(" ");

                    return (
                      <tr key={row.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ fontWeight: 600 }}>{row.email}</span>
                            {isSelf && <span className="badge badge-accent">You</span>}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                            @{row.username}
                            {fullName ? ` · ${fullName}` : ""}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span
                              className={`badge ${ROLE_BADGE_CLASS[row.role] ?? "badge-neutral"}`}
                            >
                              {row.role}
                            </span>
                            <select
                              aria-label={`Role for ${row.email}`}
                              className="form-input"
                              style={{ width: 124, padding: "5px 8px", fontSize: 13 }}
                              value={row.role}
                              disabled={isSelf || isBusy}
                              title={isSelf ? "You cannot change your own role" : undefined}
                              onChange={(e) =>
                                handlePatchUser(
                                  row.id,
                                  { role: e.target.value },
                                  `Updated role for ${row.email} to ${e.target.value}.`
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
                        <td>
                          <select
                            aria-label={`Linked employee for ${row.email}`}
                            className="form-input"
                            style={{ minWidth: 190, padding: "5px 8px", fontSize: 13 }}
                            value={row.employee ? String(row.employee) : ""}
                            disabled={isBusy}
                            onChange={(e) => {
                              const nextEmployee = e.target.value ? Number(e.target.value) : null;
                              handlePatchUser(
                                row.id,
                                { employee: nextEmployee },
                                nextEmployee
                                  ? `Linked employee profile to ${row.email}.`
                                  : `Unlinked employee profile from ${row.email}.`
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
                        <td>
                          <span
                            className={`badge ${row.is_active ? "badge-success" : "badge-danger"}`}
                          >
                            {row.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="font-mono" style={{ fontSize: 12.5 }}>
                          {formatDate(row.date_joined)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${row.is_active ? "btn-danger" : "btn-primary"}`}
                            disabled={isSelf || isBusy}
                            title={
                              isSelf ? "You cannot deactivate your own account" : undefined
                            }
                            onClick={() =>
                              handlePatchUser(
                                row.id,
                                { is_active: !row.is_active },
                                row.is_active
                                  ? `Deactivated ${row.email}.`
                                  : `Activated ${row.email}.`
                              )
                            }
                          >
                            {isBusy
                              ? "Saving…"
                              : row.is_active
                                ? "Deactivate"
                                : "Activate"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataState>
        </section>
      </div>
    </DashboardLayout>
  );
}
