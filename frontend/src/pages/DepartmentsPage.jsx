import { useCallback, useEffect, useState } from "react";
import DataState from "../components/DataState";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "../utils/apiHelpers";

const INITIAL_FORM = {
  name: "",
  manager: "",
  budget: "0.00",
};

function formatMoney(val) {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return val ?? "0.00";
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function DepartmentsPage() {
  const { role } = useAuth();
  const isAdmin = role === "admin";

  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchFilter, setSearchFilter] = useState("");

  // Admin-only manager selector & form state
  const [employees, setEmployees] = useState([]);
  const [editingDept, setEditingDept] = useState(null);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState(null);
  const [rowSuccess, setRowSuccess] = useState(null);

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

  function resetForm() {
    setEditingDept(null);
    setFormState(INITIAL_FORM);
    setFormError(null);
    setFormSuccess(null);
  }

  function startEdit(dept) {
    setEditingDept(dept);
    setFormState({
      name: dept.name ?? "",
      manager: dept.manager ? String(dept.manager) : "",
      budget: dept.budget ?? "0.00",
    });
    setFormError(null);
    setFormSuccess(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setFormSuccess(null);

    const payload = {
      name: formState.name.trim(),
      manager: formState.manager ? Number(formState.manager) : null,
      budget: formState.budget === "" ? "0.00" : formState.budget,
    };

    try {
      if (editingDept) {
        await api.patch(`/departments/${editingDept.id}/`, payload);
        setFormSuccess(`Updated department "${payload.name}".`);
        setEditingDept(null);
        setFormState(INITIAL_FORM);
      } else {
        await api.post("/departments/", payload);
        setFormSuccess(`Created department "${payload.name}".`);
        setFormState(INITIAL_FORM);
      }
      await loadDepartments();
    } catch (err) {
      setFormError(
        extractApiError(
          err,
          editingDept ? "Unable to update department." : "Unable to create department."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(dept) {
    setBusyId(dept.id);
    setRowError(null);
    setRowSuccess(null);
    try {
      await api.delete(`/departments/${dept.id}/`);
      setRowSuccess(`Deleted department "${dept.name}".`);
      if (editingDept?.id === dept.id) {
        setEditingDept(null);
        setFormState(INITIAL_FORM);
      }
      await loadDepartments();
    } catch (err) {
      setRowError(extractApiError(err, "Unable to delete department."));
    } finally {
      setBusyId(null);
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
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadDepartments}
          disabled={loading}
        >
          Refresh
        </button>
      }
    >
      <div className="dashboard-stack">
        {isAdmin && (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  {editingDept ? `Edit Department (${editingDept.name})` : "Create Department"}
                </h2>
                <p className="card-subtitle">
                  {editingDept
                    ? "Update the department name, manager, or budget."
                    : "Add a new department and optionally assign a department manager."}
                </p>
              </div>
              {editingDept && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="card-body">
              <form className="form-stack" onSubmit={handleSubmit}>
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
                    <label className="form-label" htmlFor="dept-name">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="dept-manager">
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

                  <div className="form-field">
                    <label className="form-label" htmlFor="dept-budget">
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
                </div>

                <div className="btn-group">
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving
                      ? "Saving…"
                      : editingDept
                        ? "Save Changes"
                        : "Create Department"}
                  </button>
                  {editingDept && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={resetForm}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Departments</h2>
              <p className="card-subtitle">
                {isAdmin ? "Manage departments and budgets." : "Read-only department directory."}
              </p>
            </div>
            <div className="btn-group">
              <input
                type="search"
                aria-label="Search departments"
                className="form-input"
                style={{ width: 220 }}
                placeholder="Search by name…"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
              />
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
            loading={loading}
            error={error}
            isEmpty={departments.length === 0}
            emptyTitle="No departments found"
            emptyMessage={
              searchFilter.trim()
                ? "No departments match your search query."
                : isAdmin
                  ? "Create a department above to organize employees."
                  : "No departments have been configured yet."
            }
            onRetry={loadDepartments}
          >
            <div className="table-wrap">
              <table className="ems-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Manager</th>
                    <th>Employees</th>
                    <th>Budget</th>
                    {isAdmin && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {departments.map((dept) => {
                    const isBusy = busyId === dept.id;
                    return (
                      <tr key={dept.id}>
                        <td style={{ fontWeight: 600 }}>{dept.name}</td>
                        <td>{dept.manager_name || "—"}</td>
                        <td className="font-mono">{dept.employee_count ?? 0}</td>
                        <td className="font-mono">${formatMoney(dept.budget)}</td>
                        {isAdmin && (
                          <td>
                            <div className="btn-group">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isBusy}
                                onClick={() => startEdit(dept)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={isBusy}
                                onClick={() => handleDelete(dept)}
                              >
                                {isBusy ? "Deleting…" : "Delete"}
                              </button>
                            </div>
                          </td>
                        )}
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
