import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";

const STATUS_BADGE_CLASS = {
  active: "badge-success",
  inactive: "badge-neutral",
};

const INITIAL_FORM = {
  employee_code: "",
  name: "",
  email: "",
  phone: "",
  department: "",
  designation: "",
  date_of_joining: "",
  salary: "",
  status: "active",
};

function formatMoney(val) {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return val ?? "0.00";
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function EmployeesPage() {
  const { role } = useAuth();
  const isAdminOrHr = role === "admin" || role === "hr";
  const isAdmin = role === "admin";

  // Employee self-service profile
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(!isAdminOrHr);
  const [profileError, setProfileError] = useState(null);
  const [profileUnlinked, setProfileUnlinked] = useState(false);

  // Admin / HR state
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(isAdminOrHr);
  const [employeesError, setEmployeesError] = useState(null);
  const [departments, setDepartments] = useState([]);

  // Filters
  const [searchFilter, setSearchFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Create / Edit form
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  // Row deletion
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState(null);
  const [rowSuccess, setRowSuccess] = useState(null);

  const loadMyProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    setProfileUnlinked(false);
    try {
      const response = await api.get("/employees/me/");
      setProfile(response.data);
    } catch (err) {
      if (err?.response?.status === 404) {
        setProfile(null);
        setProfileUnlinked(true);
      } else {
        setProfileError(extractApiError(err, "Unable to load your employee profile."));
      }
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const loadDepartments = useCallback(async () => {
    try {
      const list = await fetchAllPages("/departments/");
      setDepartments(list);
    } catch {
      setDepartments([]);
    }
  }, []);

  const loadEmployees = useCallback(async () => {
    setEmployeesLoading(true);
    setEmployeesError(null);
    try {
      const params = {};
      if (searchFilter.trim()) params.search = searchFilter.trim();
      if (departmentFilter) params.department = departmentFilter;
      if (statusFilter) params.status = statusFilter;

      const response = await api.get("/employees/", { params });
      setEmployees(unwrapRows(response.data));
    } catch (err) {
      setEmployeesError(extractApiError(err, "Unable to load employees."));
    } finally {
      setEmployeesLoading(false);
    }
  }, [searchFilter, departmentFilter, statusFilter]);

  useEffect(() => {
    if (isAdminOrHr) {
      loadDepartments();
    } else {
      loadMyProfile();
    }
  }, [isAdminOrHr, loadDepartments, loadMyProfile]);

  useEffect(() => {
    if (isAdminOrHr) {
      loadEmployees();
    }
  }, [isAdminOrHr, loadEmployees]);

  function startCreateMode() {
    setEditingEmployee(null);
    setFormState(INITIAL_FORM);
    setFormError(null);
    setFormSuccess(null);
  }

  function startEditEmployee(emp) {
    setEditingEmployee(emp);
    setFormState({
      employee_code: emp.employee_code ?? "",
      name: emp.name ?? "",
      email: emp.email ?? "",
      phone: emp.phone ?? "",
      department: emp.department ? String(emp.department) : "",
      designation: emp.designation ?? "",
      date_of_joining: emp.date_of_joining ?? "",
      salary: emp.salary ?? "",
      status: emp.status ?? "active",
    });
    setFormError(null);
    setFormSuccess(null);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setFormSuccess(null);

    const payload = {
      employee_code: formState.employee_code.trim(),
      name: formState.name.trim(),
      email: formState.email.trim(),
      phone: formState.phone.trim(),
      department: formState.department ? Number(formState.department) : null,
      designation: formState.designation.trim(),
      date_of_joining: formState.date_of_joining,
      salary: formState.salary,
      status: formState.status,
    };

    try {
      if (editingEmployee) {
        await api.patch(`/employees/${editingEmployee.id}/`, payload);
        setFormSuccess(`Updated employee ${payload.employee_code}.`);
        setEditingEmployee(null);
        setFormState(INITIAL_FORM);
      } else {
        await api.post("/employees/", payload);
        setFormSuccess(`Created employee ${payload.employee_code}.`);
        setFormState(INITIAL_FORM);
      }
      await loadEmployees();
    } catch (err) {
      setFormError(
        extractApiError(
          err,
          editingEmployee ? "Unable to update employee." : "Unable to create employee."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEmployee(emp) {
    setBusyId(emp.id);
    setRowError(null);
    setRowSuccess(null);
    try {
      await api.delete(`/employees/${emp.id}/`);
      setRowSuccess(`Deleted employee ${emp.employee_code} (${emp.name}).`);
      if (editingEmployee?.id === emp.id) {
        setEditingEmployee(null);
        setFormState(INITIAL_FORM);
      }
      await loadEmployees();
    } catch (err) {
      setRowError(extractApiError(err, "Unable to delete employee."));
    } finally {
      setBusyId(null);
    }
  }

  function handleRefresh() {
    if (isAdminOrHr) {
      loadDepartments();
      loadEmployees();
    } else {
      loadMyProfile();
    }
  }

  const hasFilters = Boolean(searchFilter.trim() || departmentFilter || statusFilter);

  return (
    <DashboardLayout
      title="Employees"
      subtitle={
        isAdminOrHr
          ? "Manage employee records, department assignments, and compensation details."
          : "View your personal employee profile and employment details."
      }
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={isAdminOrHr ? employeesLoading : profileLoading}
        >
          Refresh
        </button>
      }
    >
      {!isAdminOrHr ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">My Employee Profile</h2>
              <p className="card-subtitle">Read-only employment record linked to your account.</p>
            </div>
            {profile?.status && (
              <span className={`badge ${STATUS_BADGE_CLASS[profile.status] ?? "badge-neutral"}`}>
                {profile.status}
              </span>
            )}
          </div>

          <DataState
            loading={profileLoading}
            error={profileError}
            isEmpty={profileUnlinked || !profile}
            emptyTitle="No employee record linked"
            emptyMessage="Your user account is not linked to an employee profile yet. Contact HR or an administrator."
            onRetry={loadMyProfile}
          >
            {profile && (
              <div className="card-body">
                <div className="key-value-list">
                  <div className="kv-item">
                    <span className="kv-label">Employee Code</span>
                    <span className="kv-value font-mono">{profile.employee_code}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Full Name</span>
                    <span className="kv-value">{profile.name}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Email</span>
                    <span className="kv-value">{profile.email}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Phone</span>
                    <span className="kv-value font-mono">{profile.phone || "—"}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Department</span>
                    <span className="kv-value">{profile.department_name || "—"}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Designation</span>
                    <span className="kv-value">{profile.designation || "—"}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Date of Joining</span>
                    <span className="kv-value font-mono">{profile.date_of_joining}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Base Salary</span>
                    <span className="kv-value font-mono">${formatMoney(profile.salary)}</span>
                  </div>
                  <div className="kv-item">
                    <span className="kv-label">Status</span>
                    <span className="kv-value">
                      <span
                        className={`badge ${STATUS_BADGE_CLASS[profile.status] ?? "badge-neutral"}`}
                      >
                        {profile.status}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </DataState>
        </section>
      ) : (
        <div className="dashboard-stack">
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  {editingEmployee
                    ? `Edit Employee (${editingEmployee.employee_code})`
                    : "Add Employee"}
                </h2>
                <p className="card-subtitle">
                  {editingEmployee
                    ? "Update employee profile, department, salary, or status."
                    : "Create a new employee profile in the directory."}
                </p>
              </div>
              {editingEmployee && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={startCreateMode}
                  disabled={saving}
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="card-body">
              <form className="form-stack" onSubmit={handleFormSubmit}>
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
                    <label className="form-label" htmlFor="emp-code">
                      Employee Code
                    </label>
                    <input
                      id="emp-code"
                      className="form-input font-mono"
                      type="text"
                      maxLength={20}
                      placeholder="e.g. EMP-001"
                      value={formState.employee_code}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, employee_code: e.target.value }))
                      }
                      required
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-name">
                      Full Name
                    </label>
                    <input
                      id="emp-name"
                      className="form-input"
                      type="text"
                      maxLength={150}
                      value={formState.name}
                      onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                      required
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-email">
                      Email
                    </label>
                    <input
                      id="emp-email"
                      className="form-input"
                      type="email"
                      value={formState.email}
                      onChange={(e) => setFormState((prev) => ({ ...prev, email: e.target.value }))}
                      required
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-phone">
                      Phone
                    </label>
                    <input
                      id="emp-phone"
                      className="form-input font-mono"
                      type="text"
                      maxLength={20}
                      value={formState.phone}
                      onChange={(e) => setFormState((prev) => ({ ...prev, phone: e.target.value }))}
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-department">
                      Department
                    </label>
                    <select
                      id="emp-department"
                      className="form-input"
                      value={formState.department}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, department: e.target.value }))
                      }
                      disabled={saving}
                    >
                      <option value="">No department</option>
                      {departments.map((dept) => (
                        <option key={dept.id} value={String(dept.id)}>
                          {dept.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-designation">
                      Designation
                    </label>
                    <input
                      id="emp-designation"
                      className="form-input"
                      type="text"
                      maxLength={100}
                      value={formState.designation}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, designation: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-doj">
                      Date of Joining
                    </label>
                    <input
                      id="emp-doj"
                      className="form-input"
                      type="date"
                      value={formState.date_of_joining}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, date_of_joining: e.target.value }))
                      }
                      required
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-salary">
                      Salary
                    </label>
                    <input
                      id="emp-salary"
                      className="form-input font-mono"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formState.salary}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, salary: e.target.value }))
                      }
                      required
                      disabled={saving}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="emp-status">
                      Status
                    </label>
                    <select
                      id="emp-status"
                      className="form-input"
                      value={formState.status}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, status: e.target.value }))
                      }
                      disabled={saving}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="btn-group">
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving
                      ? "Saving…"
                      : editingEmployee
                        ? "Save Changes"
                        : "Create Employee"}
                  </button>
                  {editingEmployee && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={startCreateMode}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Employee Directory</h2>
                <p className="card-subtitle">
                  Search by code, name, or email, and filter by department or status.
                </p>
              </div>
            </div>

            <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="filter-bar">
                <div className="form-field">
                  <label className="form-label" htmlFor="emp-search">
                    Search
                  </label>
                  <input
                    id="emp-search"
                    className="form-input"
                    type="search"
                    placeholder="Code, name, or email…"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="emp-filter-department">
                    Department
                  </label>
                  <select
                    id="emp-filter-department"
                    className="form-input"
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                  >
                    <option value="">All departments</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={String(dept.id)}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="emp-filter-status">
                    Status
                  </label>
                  <select
                    id="emp-filter-status"
                    className="form-input"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                {hasFilters && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSearchFilter("");
                      setDepartmentFilter("");
                      setStatusFilter("");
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
              loading={employeesLoading}
              error={employeesError}
              isEmpty={employees.length === 0}
              emptyTitle="No employees found"
              emptyMessage={
                hasFilters
                  ? "No employees match your current search or filter criteria."
                  : "Create an employee record above to populate the directory."
              }
              onRetry={loadEmployees}
            >
              <div className="table-wrap">
                <table className="ems-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Department</th>
                      <th>Designation</th>
                      <th>Joined</th>
                      <th>Salary</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => {
                      const isBusy = busyId === emp.id;
                      return (
                        <tr key={emp.id}>
                          <td className="font-mono">{emp.employee_code}</td>
                          <td style={{ fontWeight: 600 }}>{emp.name}</td>
                          <td>{emp.email}</td>
                          <td>{emp.department_name || "—"}</td>
                          <td>{emp.designation || "—"}</td>
                          <td className="font-mono">{emp.date_of_joining}</td>
                          <td className="font-mono">${formatMoney(emp.salary)}</td>
                          <td>
                            <span
                              className={`badge ${STATUS_BADGE_CLASS[emp.status] ?? "badge-neutral"}`}
                            >
                              {emp.status}
                            </span>
                          </td>
                          <td>
                            <div className="btn-group">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isBusy}
                                onClick={() => startEditEmployee(emp)}
                              >
                                Edit
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteEmployee(emp)}
                                >
                                  {isBusy ? "Deleting…" : "Delete"}
                                </button>
                              )}
                            </div>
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
      )}
    </DashboardLayout>
  );
}
