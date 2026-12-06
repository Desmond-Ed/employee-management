import { useEffect, useState } from "react";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import { updateMe } from "../services/authService";
import { extractApiError } from "../utils/apiHelpers";

const ROLE_LABELS = {
  admin: "Admin",
  hr: "HR",
  employee: "Employee",
};

export default function ProfilePage() {
  const { user, role, updateUser } = useAuth();
  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  useEffect(() => {
    setFirstName(user?.first_name ?? "");
    setLastName(user?.last_name ?? "");
  }, [user?.first_name, user?.last_name]);

  const isDirty =
    firstName.trim() !== (user?.first_name ?? "") ||
    lastName.trim() !== (user?.last_name ?? "");

  function handleFirstNameChange(e) {
    setFirstName(e.target.value);
    if (success) setSuccess(null);
    if (error) setError(null);
  }

  function handleLastNameChange(e) {
    setLastName(e.target.value);
    if (success) setSuccess(null);
    if (error) setError(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isDirty) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const data = await updateMe({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
      });
      if (typeof updateUser === "function") {
        updateUser(data);
      }
      setFirstName(data.first_name ?? "");
      setLastName(data.last_name ?? "");
      setSuccess("Profile updated successfully.");
    } catch (err) {
      setError(extractApiError(err, "Unable to update profile."));
    } finally {
      setSubmitting(false);
    }
  }

  const roleLabel = ROLE_LABELS[role] ?? "Employee";

  return (
    <DashboardLayout
      title="My Profile"
      subtitle="View your account details and update your personal information."
    >
      <div style={{ display: "grid", gap: "1.25rem", maxWidth: "720px" }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Account Summary</h2>
              <p className="card-subtitle">
                Email, username, and role are managed by your administrator.
              </p>
            </div>
            <span className="badge badge-accent">{roleLabel}</span>
          </div>
          <div className="card-body">
            <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
              <div>
                <div className="form-label">Email</div>
                <div className="font-mono" data-testid="profile-email">
                  {user?.email || "—"}
                </div>
              </div>
              <div>
                <div className="form-label">Username</div>
                <div className="font-mono" data-testid="profile-username">
                  {user?.username || "—"}
                </div>
              </div>
              <div>
                <div className="form-label">Role</div>
                <div data-testid="profile-role">{roleLabel}</div>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Personal Information</h2>
              <p className="card-subtitle">Update how your name appears across the portal.</p>
            </div>
          </div>
          <form className="card-body" onSubmit={handleSubmit}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}
              {success && (
                <div className="alert alert-success" role="status">
                  {success}
                </div>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="profile-first-name">
                  First name
                </label>
                <input
                  id="profile-first-name"
                  type="text"
                  className="form-input"
                  value={firstName}
                  onChange={handleFirstNameChange}
                  maxLength={150}
                  autoComplete="given-name"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="profile-last-name">
                  Last name
                </label>
                <input
                  id="profile-last-name"
                  type="text"
                  className="form-input"
                  value={lastName}
                  onChange={handleLastNameChange}
                  maxLength={150}
                  autoComplete="family-name"
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !isDirty}
                >
                  {submitting ? "Saving..." : "Save changes"}
                </button>
              </div>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Password &amp; Security</h2>
              <p className="card-subtitle">Keep your account secure with a strong password.</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPasswordModal(true)}
            >
              Update password
            </button>
          </div>
        </section>
      </div>

      {showPasswordModal && (
        <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />
      )}
    </DashboardLayout>
  );
}
