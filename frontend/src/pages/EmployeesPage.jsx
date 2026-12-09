import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Pencil, Plus, RefreshCw, Search, Trash2, UserCheck, X } from "lucide-react";
import DataState from "../components/DataState";
import Avatar from "../components/ui/Avatar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";
import { formatMoney } from "../utils/formatters";

const STATUS_BADGE_CLASS = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  inactive: "bg-zinc-100 text-zinc-600 ring-zinc-200/70",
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

export default function EmployeesPage() {
  const { role } = useAuth();
  const toast = useToast();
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

  // Drawer Create / Edit form
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  // ConfirmDialog deletion
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [rowError, setRowError] = useState(null);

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

  function openCreateDrawer() {
    setEditingEmployee(null);
    setFormState(INITIAL_FORM);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(emp) {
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
    setDrawerOpen(true);
  }

  function closeDrawer() {
    if (saving) return;
    setDrawerOpen(false);
    setEditingEmployee(null);
    setFormError(null);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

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
        toast.success(`Updated employee ${payload.employee_code}.`);
      } else {
        await api.post("/employees/", payload);
        toast.success(`Created employee ${payload.employee_code}.`);
      }
      setDrawerOpen(false);
      setEditingEmployee(null);
      setFormState(INITIAL_FORM);
      await loadEmployees();
    } catch (err) {
      setFormError(
        extractApiError(
          err,
          editingEmployee ? "Unable to update employee." : "Unable to create employee.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setRowError(null);
    try {
      await api.delete(`/employees/${deleteTarget.id}/`);
      toast.success(`Deleted employee ${deleteTarget.employee_code} (${deleteTarget.name}).`);
      if (editingEmployee?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditingEmployee(null);
        setFormState(INITIAL_FORM);
      }
      setDeleteTarget(null);
      await loadEmployees();
    } catch (err) {
      const msg = extractApiError(err, "Unable to delete employee.");
      setRowError(msg);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isAdminOrHr ? employeesLoading : profileLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${(isAdminOrHr ? employeesLoading : profileLoading) ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {isAdminOrHr && (
            <button
              type="button"
              onClick={openCreateDrawer}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Employee</span>
            </button>
          )}
        </div>
      }
    >
      {!isAdminOrHr ? (
        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  My Employee Profile
                </h2>
                <p className="text-xs text-zinc-500">
                  Read-only employment record linked to your account.
                </p>
              </div>
            </div>
            {profile?.status && (
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                  STATUS_BADGE_CLASS[profile.status] ??
                  "bg-zinc-100 text-zinc-600 ring-zinc-200/70"
                }`}
              >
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
              <div className="space-y-5 p-5">
                <div className="flex items-center gap-3.5 border-b border-zinc-100 pb-4">
                  <Avatar name={profile.name} email={profile.email} size="lg" />
                  <div>
                    <div className="text-base font-semibold text-zinc-950">{profile.name}</div>
                    <div className="text-xs text-zinc-500">
                      {profile.designation || "Team Member"}
                      {profile.department_name ? ` · ${profile.department_name}` : ""}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Employee Code
                    </span>
                    <span className="mt-1 block font-mono text-sm font-semibold text-zinc-950">
                      {profile.employee_code}
                    </span>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Email
                    </span>
                    <span className="mt-1 block truncate text-sm font-medium text-zinc-900">
                      {profile.email}
                    </span>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Phone
                    </span>
                    <span className="mt-1 block font-mono text-sm font-medium text-zinc-900">
                      {profile.phone || "—"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Department
                    </span>
                    <span className="mt-1 block text-sm font-medium text-zinc-900">
                      {profile.department_name || "—"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Date of Joining
                    </span>
                    <span className="mt-1 block font-mono text-sm font-medium text-zinc-900">
                      {profile.date_of_joining}
                    </span>
                  </div>
                  <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
                    <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Base Salary
                    </span>
                    <span className="mt-1 block font-mono text-sm font-semibold text-zinc-950">
                      ${formatMoney(profile.salary)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </DataState>
        </section>
      ) : (
        <div className="space-y-5">
          <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Employee Directory
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Search by code, name, or email, and filter by department or status.
                </p>
              </div>
              <span className="rounded-md bg-zinc-100 px-2 py-1 font-mono text-xs font-medium text-zinc-600">
                {employees.length} {employees.length === 1 ? "record" : "records"}
              </span>
            </div>

            <div className="border-b border-zinc-200/80 bg-zinc-50/50 px-5 py-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-600" htmlFor="emp-search">
                    Search
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="emp-search"
                      className="form-input pl-8"
                      type="search"
                      placeholder="Code, name, or email…"
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-600"
                    htmlFor="emp-filter-department"
                  >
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

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-600"
                    htmlFor="emp-filter-status"
                  >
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
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchFilter("");
                        setDepartmentFilter("");
                        setStatusFilter("");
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
              loading={employeesLoading}
              error={employeesError}
              isEmpty={employees.length === 0}
              emptyTitle="No employees found"
              emptyMessage={
                hasFilters
                  ? "No employees match your current search or filter criteria."
                  : "Click Add Employee to create the first employee record."
              }
              onRetry={loadEmployees}
            >
              <table className="block w-full text-left text-[13px] md:table">
                <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Designation</th>
                    <th className="px-5 py-3">Joined</th>
                    <th className="px-5 py-3">Salary</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                  {employees.map((emp) => (
                    <tr
                      key={emp.id}
                      className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                    >
                      <td className="block pb-1 md:table-cell md:px-5 md:py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={emp.name} email={emp.email} size="md" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-zinc-950">{emp.name}</div>
                            <div className="truncate text-xs text-zinc-500">
                              <span className="font-mono text-zinc-600">{emp.employee_code}</span>
                              {emp.email ? ` · ${emp.email}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Department
                        </span>
                        <span>{emp.department_name || "—"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Designation
                        </span>
                        <span>{emp.designation || "—"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-xs text-zinc-600 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Joined
                        </span>
                        <span>{emp.date_of_joining}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                        <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Salary
                        </span>
                        <span>${formatMoney(emp.salary)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 md:py-3">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                          Status
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_BADGE_CLASS[emp.status] ??
                            "bg-zinc-100 text-zinc-600 ring-zinc-200/70"
                          }`}
                        >
                          {emp.status}
                        </span>
                      </td>
                      <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => openEditDrawer(emp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => setDeleteTarget(emp)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataState>
          </section>

          <SlideOverDrawer
            open={drawerOpen}
            onClose={closeDrawer}
            title={
              editingEmployee
                ? `Edit Employee (${editingEmployee.employee_code})`
                : "Add Employee"
            }
            subtitle={
              editingEmployee
                ? "Update employee profile, department, salary, or status."
                : "Create a new employee profile in the directory."
            }
          >
            <form className="space-y-4" onSubmit={handleFormSubmit}>
              {formError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-code">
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

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-status">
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

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-name">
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

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-email">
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

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-phone">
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

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="emp-department"
                  >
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
              </div>

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="emp-designation"
                >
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

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-doj">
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

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="emp-salary">
                    Salary
                  </label>
                  <input
                    id="emp-salary"
                    className="form-input font-mono"
                    type="number"
                    min="0"
                    step="0.01"
                    value={formState.salary}
                    onChange={(e) => setFormState((prev) => ({ ...prev, salary: e.target.value }))}
                    required
                    disabled={saving}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={closeDrawer}
                  disabled={saving}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55"
                >
                  {saving ? "Saving…" : editingEmployee ? "Save Changes" : "Create Employee"}
                </button>
              </div>
            </form>
          </SlideOverDrawer>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            danger
            loading={deleting}
            title="Delete employee?"
            description={
              deleteTarget
                ? `This will permanently remove ${deleteTarget.name} (${deleteTarget.employee_code}) from the directory.`
                : ""
            }
            confirmLabel="Confirm Delete"
            onClose={() => {
              if (!deleting) setDeleteTarget(null);
            }}
            onConfirm={handleConfirmDelete}
          />
        </div>
      )}
    </DashboardLayout>
  );
}
