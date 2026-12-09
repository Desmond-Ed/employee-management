import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Building2, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import DataState from "../components/DataState";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SlideOverDrawer from "../components/ui/SlideOverDrawer";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";
import { formatMoney } from "../utils/formatters";

const INITIAL_FORM = {
  name: "",
  manager: "",
  budget: "0.00",
};

export default function DepartmentsPage() {
  const { role } = useAuth();
  const toast = useToast();
  const isAdmin = role === "admin";

  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchFilter, setSearchFilter] = useState("");

  // Admin-only drawer & form state
  const [employees, setEmployees] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  // ConfirmDialog deletion
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [rowError, setRowError] = useState(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = searchFilter.trim() ? { search: searchFilter.trim() } : {};
      const response = await api.get("/departments/", { params });
      setDepartments(unwrapRows(response.data));
    } catch (err) {
      setError(extractApiError(err, "Unable to load departments."));
    } finally {
      setLoading(false);
    }
  }, [searchFilter]);

  const loadEmployees = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const list = await fetchAllPages("/employees/");
      setEmployees(list);
    } catch {
      setEmployees([]);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  function openCreateDrawer() {
    setEditingDept(null);
    setFormState(INITIAL_FORM);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(dept) {
    setEditingDept(dept);
    setFormState({
      name: dept.name ?? "",
      manager: dept.manager ? String(dept.manager) : "",
      budget: dept.budget ?? "0.00",
    });
    setFormError(null);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    if (saving) return;
    setDrawerOpen(false);
    setEditingDept(null);
    setFormError(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

    const payload = {
      name: formState.name.trim(),
      manager: formState.manager ? Number(formState.manager) : null,
      budget: formState.budget === "" ? "0.00" : formState.budget,
    };

    try {
      if (editingDept) {
        await api.patch(`/departments/${editingDept.id}/`, payload);
        toast.success(`Updated department "${payload.name}".`);
      } else {
        await api.post("/departments/", payload);
        toast.success(`Created department "${payload.name}".`);
      }
      setDrawerOpen(false);
      setEditingDept(null);
      setFormState(INITIAL_FORM);
      await loadDepartments();
    } catch (err) {
      setFormError(
        extractApiError(
          err,
          editingDept ? "Unable to update department." : "Unable to create department.",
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
      await api.delete(`/departments/${deleteTarget.id}/`);
      toast.success(`Deleted department "${deleteTarget.name}".`);
      if (editingDept?.id === deleteTarget.id) {
        setDrawerOpen(false);
        setEditingDept(null);
        setFormState(INITIAL_FORM);
      }
      setDeleteTarget(null);
      await loadDepartments();
    } catch (err) {
      const msg = extractApiError(err, "Unable to delete department.");
      setRowError(msg);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <DashboardLayout
      title="Departments"
      subtitle={
        isAdmin
          ? "Create organizational departments, assign managers, and track budgets."
          : "View organizational departments, assigned managers, headcount, and budgets."
      }
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDepartments}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-55"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateDrawer}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Department</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-zinc-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">Departments</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {isAdmin ? "Manage departments and budgets." : "Read-only department directory."}
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search departments"
                className="form-input pl-8"
                placeholder="Search by name…"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
              />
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
            loading={loading}
            error={error}
            isEmpty={departments.length === 0}
            emptyTitle="No departments found"
            emptyMessage={
              searchFilter.trim()
                ? "No departments match your search query."
                : isAdmin
                  ? "Click Create Department to organize employees."
                  : "No departments have been configured yet."
            }
            onRetry={loadDepartments}
          >
            <table className="block w-full text-left text-[13px] md:table">
              <thead className="hidden border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 md:table-header-group">
                <tr>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Manager</th>
                  <th className="px-5 py-3">Employees</th>
                  <th className="px-5 py-3">Budget</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="block divide-y divide-zinc-200 md:table-row-group md:divide-zinc-100">
                {departments.map((dept) => (
                  <tr
                    key={dept.id}
                    className="block space-y-2 p-4 transition-colors hover:bg-zinc-50/70 md:table-row md:space-y-0 md:p-0"
                  >
                    <td className="flex items-center justify-between gap-3 py-0.5 font-semibold text-zinc-950 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Name
                      </span>
                      <span>{dept.name}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 text-zinc-700 md:table-cell md:px-5 md:py-3">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Manager
                      </span>
                      <span>{dept.manager_name || "—"}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono text-zinc-700 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Employees
                      </span>
                      <span>{dept.employee_count ?? 0}</span>
                    </td>
                    <td className="flex items-center justify-between gap-3 py-0.5 font-mono font-medium text-zinc-900 md:table-cell md:px-5 md:py-3">
                      <span className="font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400 md:hidden">
                        Budget
                      </span>
                      <span>${formatMoney(dept.budget)}</span>
                    </td>
                    {isAdmin && (
                      <td className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-2.5 md:table-cell md:border-t-0 md:px-5 md:py-3 md:text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => openEditDrawer(dept)}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => setDeleteTarget(dept)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </DataState>
        </section>

        {isAdmin && (
          <>
            <SlideOverDrawer
              open={drawerOpen}
              onClose={closeDrawer}
              title={
                editingDept ? `Edit Department (${editingDept.name})` : "Create Department"
              }
              subtitle={
                editingDept
                  ? "Update the department name, manager, or budget."
                  : "Add a new department and optionally assign a department manager."
              }
            >
              <form className="space-y-4" onSubmit={handleSubmit}>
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
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="dept-name">
                    Department Name
                  </label>
                  <input
                    id="dept-name"
                    className="form-input"
                    type="text"
                    maxLength={100}
                    placeholder="e.g. Engineering"
                    value={formState.name}
                    onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                    required
                    disabled={saving}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-xs font-medium text-zinc-700"
                    htmlFor="dept-manager"
                  >
                    Manager (optional)
                  </label>
                  <select
                    id="dept-manager"
                    className="form-input"
                    value={formState.manager}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, manager: e.target.value }))
                    }
                    disabled={saving}
                  >
                    <option value="">No manager assigned</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={String(emp.id)}>
                        {emp.employee_code} — {emp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="dept-budget">
                    Budget
                  </label>
                  <input
                    id="dept-budget"
                    className="form-input font-mono"
                    type="number"
                    min="0"
                    step="0.01"
                    value={formState.budget}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, budget: e.target.value }))
                    }
                    required
                    disabled={saving}
                  />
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
                    {saving ? "Saving…" : editingDept ? "Save Changes" : "Save Department"}
                  </button>
                </div>
              </form>
            </SlideOverDrawer>

            <ConfirmDialog
              open={Boolean(deleteTarget)}
              danger
              loading={deleting}
              title="Delete department?"
              description={
                deleteTarget
                  ? `This will permanently delete the "${deleteTarget.name}" department.`
                  : ""
              }
              confirmLabel="Confirm Delete"
              onClose={() => {
                if (!deleting) setDeleteTarget(null);
              }}
              onConfirm={handleConfirmDelete}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
