import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Eye,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import DataState from "../components/DataState";
import EmployeeDossierDrawer from "../components/EmployeeDossierDrawer";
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
  inactive: "bg-slate-100 text-slate-600 ring-slate-200/70",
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

  // View & Filters
  const [viewMode, setViewMode] = useState("table");
  const [tableDensity, setTableDensity] = useState("comfortable"); // "comfortable" | "compact"
  const [searchFilter, setSearchFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // 5-Tab Dossier Drawer
  const [selectedEmployee, setSelectedEmployee] = useState(null);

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
    setSelectedEmployee(null);
    setEditingEmployee(null);
    setFormState(INITIAL_FORM);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(emp) {
    setSelectedEmployee(null);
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
        toast.success(`Updated employee ${payload.name}.`);
      } else {
        await api.post("/employees/", payload);
        toast.success(`Created employee ${payload.name}.`);
      }
      setDrawerOpen(false);
      setEditingEmployee(null);
      setFormState(INITIAL_FORM);
      await loadEmployees();
    } catch (err) {
      const msg = extractApiError(
        err,
        editingEmployee ? "Unable to update employee." : "Unable to create employee.",
      );
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteEmployee() {
    if (!deleteTarget) return;
    setDeleting(true);
    setRowError(null);
    try {
      await api.delete(`/employees/${deleteTarget.id}/`);
      toast.success(`Deleted employee ${deleteTarget.name}.`);
      if (editingEmployee?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditingEmployee(null);
      }
      if (selectedEmployee?.id === deleteTarget.id) {
        setSelectedEmployee(null);
      }
      setDeleteTarget(null);
      await loadEmployees();
    } catch (err) {
      const msg = extractApiError(err, "Unable to delete employee.");
      setRowError(msg);
      toast.error(msg);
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
      title={isAdminOrHr ? "Personnel Ledger" : "My Profile"}
      subtitle={
        isAdminOrHr
          ? "Manage employee records, department assignments, compensation, and 5-tab dossiers."
          : "View your employment details, department assignment, and compensation."
      }
      actions={
        <div className="flex items-center gap-2">
          {isAdminOrHr && (
            <>
              <div
                className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 sm:inline-flex"
                role="group"
                aria-label="Ledger view mode"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "table"}
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === "table"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === "grid"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Grid</span>
                </button>
              </div>
              <button
                type="button"
                onClick={openCreateDrawer}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Employee</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isAdminOrHr ? employeesLoading : profileLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                (isAdminOrHr ? employeesLoading : profileLoading) ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      {!isAdminOrHr ? (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                My Employee Profile
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Contact HR if any of your personal or role details need updating.
              </p>
            </div>
          </div>
          <div className="p-5">
            {profileUnlinked ? (
              <div
                className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800"
                role="alert"
              >
                Your account is not linked to an employee record yet. Please contact HR or an
                Administrator to link your profile.
              </div>
            ) : (
              <DataState
                loading={profileLoading}
                error={profileError}
                isEmpty={!profile}
                emptyTitle="No profile found"
                emptyMessage="No employee record was returned for your account."
                onRetry={loadMyProfile}
              >
                {profile && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center gap-3.5">
                      <Avatar name={profile.name} email={profile.email} size="lg" />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">{profile.name}</h3>
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                              STATUS_BADGE_CLASS[profile.status] ??
                              "bg-slate-100 text-slate-700 ring-slate-200/70"
                            }`}
                          >
                            {profile.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {profile.designation || "Team Member"} ·{" "}
                          {profile.department_name || "Unassigned"}
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Employee Code
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                          {profile.employee_code}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Email
                        </dt>
                        <dd className="mt-1 truncate text-sm font-medium text-slate-800">
                          {profile.email}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Phone
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-slate-800">
                          {profile.phone || "-"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Department
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-slate-800">
                          {profile.department_name || "Unassigned"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Date of Joining
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-slate-800">
                          {profile.date_of_joining || "-"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Base Salary
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                          ${formatMoney(profile.salary)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
              </DataState>
            )}
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {/* Toolbar: Search + Count + Status Pills + Department Chips */}
            <div className="space-y-3 border-b border-slate-200 px-5 py-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-md">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="emp-search"
                    aria-label="Search employees"
                    className="form-input pl-9"
                    type="search"
                    placeholder="Search by name, code, email, or designation…"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-slate-600">
                    {employees.length} {employees.length === 1 ? "Employee" : "Employees"}
                  </span>

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                    {[
                      { value: "", label: "All" },
                      { value: "active", label: "Active" },
                      { value: "inactive", label: "Inactive" },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        aria-pressed={statusFilter === opt.value}
                        onClick={() => setStatusFilter(opt.value)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          statusFilter === opt.value
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {viewMode === "table" && (
                    <div
                      className="hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs md:inline-flex"
                      role="group"
                      aria-label="Table row density"
                    >
                      {[
                        { value: "comfortable", label: "Comfortable" },
                        { value: "compact", label: "Compact" },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={tableDensity === opt.value}
                          onClick={() => setTableDensity(opt.value)}
                          className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                            tableDensity === opt.value
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {hasFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchFilter("");
                        setDepartmentFilter("");
                        setStatusFilter("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Single-click Department Filter Chips */}
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter by department"
              >
                <button
                  type="button"
                  onClick={() => setDepartmentFilter("")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    departmentFilter === ""
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  All Departments
                </button>
                {departments.map((dept) => {
                  const active = departmentFilter === String(dept.id);
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => setDepartmentFilter(active ? "" : String(dept.id))}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {dept.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {rowError && (
              <div className="border-b border-slate-100 px-5 py-3">
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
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
                  ? "No employee records match your current filters."
                  : "Click Add Employee to create the first staff profile."
              }
              emptyAction={
                hasFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchFilter("");
                      setDepartmentFilter("");
                      setStatusFilter("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset filters</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateDrawer}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Employee</span>
                  </button>
                )
              }
              onRetry={loadEmployees}
            >
              {viewMode === "grid" ? (
                <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  {employees.map((emp) => (
                    <article
                      key={emp.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-indigo-200"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={emp.name} email={emp.email} size="md" />
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900">
                              {emp.name}
                            </h3>
                            <p className="truncate text-xs text-slate-500">
                              {emp.designation || "Team Member"}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                            STATUS_BADGE_CLASS[emp.status] ??
                            "bg-slate-100 text-slate-700 ring-slate-200/70"
                          }`}
                        >
                          {emp.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                          {emp.department_name || "Unassigned"}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          ${formatMoney(emp.salary)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {emp.employee_code}
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEmployee(emp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDrawer(emp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(emp)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <table className="block w-full text-left text-[13px] md:table">
                  <thead className="hidden border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 md:table-header-group">
                    <tr>
                      <th scope="col" className="px-5 py-3">Employee</th>
                      <th scope="col" className="px-5 py-3">Role &amp; Team</th>
                      <th scope="col" className="px-5 py-3">Status</th>
                      <th scope="col" className="px-5 py-3">Compensation</th>
                      <th scope="col" className="px-5 py-3">Date Joined</th>
                      <th scope="col" className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-slate-200 md:table-row-group md:divide-slate-100">
                    {employees.map((emp) => {
                      const isSelected = selectedEmployee?.id === emp.id;
                      const cellPy = tableDensity === "compact" ? "md:py-2" : "md:py-3.5";
                      return (
                        <tr
                          key={emp.id}
                          onClick={() => setSelectedEmployee(emp)}
                          className={`block cursor-pointer space-y-2 p-4 transition-colors md:table-row md:space-y-0 md:p-0 ${
                            isSelected
                              ? "border-l-2 border-indigo-600 bg-indigo-50/50"
                              : "hover:bg-slate-50/70"
                          }`}
                        >
                          <td className={`block pb-1 md:table-cell md:px-5 ${cellPy}`}>
                            <div className="flex items-center gap-2.5">
                              <Avatar name={emp.name} email={emp.email} size="sm" />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900">{emp.name}</div>
                                <div className="truncate font-mono text-xs tabular-nums text-slate-500">
                                  {emp.employee_code} · {emp.email}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className={`flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 ${cellPy}`}>
                            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Role &amp; Team
                            </span>
                            <div>
                              <div className="font-medium text-slate-800">
                                {emp.designation || "-"}
                              </div>
                              <span className="mt-0.5 inline-flex rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                                {emp.department_name || "Unassigned"}
                              </span>
                            </div>
                          </td>
                          <td className={`flex items-center justify-between gap-3 py-0.5 md:table-cell md:px-5 ${cellPy}`}>
                            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Status
                            </span>
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                                STATUS_BADGE_CLASS[emp.status] ??
                                "bg-slate-100 text-slate-700 ring-slate-200/70"
                              }`}
                            >
                              {emp.status}
                            </span>
                          </td>
                          <td className={`flex items-center justify-between gap-3 py-0.5 font-mono font-medium tabular-nums text-slate-900 md:table-cell md:px-5 ${cellPy}`}>
                            <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Compensation
                            </span>
                            <span>${formatMoney(emp.salary)}</span>
                          </td>
                          <td className={`flex items-center justify-between gap-3 py-0.5 font-mono text-xs tabular-nums text-slate-600 md:table-cell md:px-5 ${cellPy}`}>
                            <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-slate-400 md:hidden">
                              Date Joined
                            </span>
                            <span>{emp.date_of_joining || "-"}</span>
                          </td>
                          <td
                            onClick={(e) => e.stopPropagation()}
                            className={`flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 ${cellPy} md:text-right`}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedEmployee(emp)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditDrawer(emp)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(emp)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </DataState>
          </section>

          {/* 5-Tab Employee Details Dossier Drawer */}
          <EmployeeDossierDrawer
            employee={selectedEmployee}
            open={Boolean(selectedEmployee)}
            isAdmin={isAdmin}
            onClose={() => setSelectedEmployee(null)}
            onQuickEdit={(emp) => openEditDrawer(emp)}
            onRequestDelete={(emp) => setDeleteTarget(emp)}
          />

          {/* Create / Edit Employee SlideOverDrawer */}
          <SlideOverDrawer
            open={drawerOpen}
            onClose={closeDrawer}
            title={
              editingEmployee ? `Edit Employee (${editingEmployee.employee_code})` : "Add Employee"
            }
            subtitle={
              editingEmployee
                ? "Update employee profile, department, compensation, or status."
                : "Create a new employee profile in the directory."
            }
            footer={
              <>
                <button
                  type="button"
                  onClick={closeDrawer}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="employee-drawer-form"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-55"
                >
                  {saving ? "Saving…" : editingEmployee ? "Save Changes" : "Create Employee"}
                </button>
              </>
            }
          >
            <form id="employee-drawer-form" className="space-y-4" onSubmit={handleFormSubmit}>
              {formError && (
                <div
                  className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-code">
                    Employee Code
                  </label>
                  <input
                    id="emp-code"
                    className="form-input font-mono"
                    type="text"
                    maxLength={20}
                    placeholder="e.g. EMP042"
                    value={formState.employee_code}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, employee_code: e.target.value }))
                    }
                    required
                    disabled={saving}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-name">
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
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="emp-email">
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-phone">
                    Phone (optional)
                  </label>
                  <input
                    id="emp-phone"
                    className="form-input"
                    type="text"
                    maxLength={20}
                    value={formState.phone}
                    onChange={(e) => setFormState((prev) => ({ ...prev, phone: e.target.value }))}
                    disabled={saving}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-dept">
                    Department
                  </label>
                  <select
                    id="emp-dept"
                    className="form-input"
                    value={formState.department}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, department: e.target.value }))
                    }
                    disabled={saving}
                  >
                    <option value="">Unassigned</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={String(dept.id)}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  className="block text-xs font-medium text-slate-700"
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-doj">
                    Date of Joining
                  </label>
                  <input
                    id="emp-doj"
                    className="form-input font-mono"
                    type="date"
                    value={formState.date_of_joining}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, date_of_joining: e.target.value }))
                    }
                    required
                    disabled={saving}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="emp-salary">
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

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="emp-status">
                  Status
                </label>
                <select
                  id="emp-status"
                  className="form-input"
                  value={formState.status}
                  onChange={(e) => setFormState((prev) => ({ ...prev, status: e.target.value }))}
                  disabled={saving}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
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
                ? `This will permanently remove ${deleteTarget.name} (${deleteTarget.employee_code}) and record an audit log entry.`
                : ""
            }
            confirmLabel="Confirm Delete"
            onClose={() => {
              if (!deleting) setDeleteTarget(null);
            }}
            onConfirm={confirmDeleteEmployee}
          />
        </div>
      )}
    </DashboardLayout>
  );
}
