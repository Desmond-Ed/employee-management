import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, User } from "lucide-react";
import ChangePasswordModal from "../components/ChangePasswordModal";
import Avatar from "../components/ui/Avatar";
import { useToast } from "../components/ui/useToast";
import { useAuth } from "../hooks/useAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import { updateMe } from "../services/authService";
import { extractApiError } from "../utils/apiHelpers";

const ROLE_LABELS = {
  admin: "Admin",
  hr: "HR",
  employee: "Employee",
};

const ROLE_BADGE_CLASS = {
  admin: "bg-teal-50 text-teal-700 ring-teal-200/70",
  hr: "bg-amber-50 text-amber-700 ring-amber-200/70",
  employee: "bg-zinc-100 text-zinc-700 ring-zinc-200/70",
};

export default function ProfilePage() {
  const { user, role, updateUser } = useAuth();
  const toast = useToast();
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
      toast.success("Profile updated successfully.");
    } catch (err) {
      const msg = extractApiError(err, "Unable to update profile.");
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const roleLabel = ROLE_LABELS[role] ?? "Employee";
  const displayName = [user?.first_name, user?.last_name].filter(Boolean).join(" ");

  return (
    <DashboardLayout
      title="My Profile"
      subtitle="View your account details and update your personal information."
    >
      <div className="max-w-3xl space-y-5">
        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex items-center gap-3">
              <Avatar name={displayName} email={user?.email} role={role} size="lg" />
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Account Summary
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Email, username, and role are managed by your administrator.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                ROLE_BADGE_CLASS[role] ?? ROLE_BADGE_CLASS.employee
              }`}
            >
              {roleLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
            <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Email
              </div>
              <div
                className="mt-1 truncate font-mono text-xs font-medium text-zinc-900"
                data-testid="profile-email"
              >
                {user?.email || "—"}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Username
              </div>
              <div
                className="mt-1 truncate font-mono text-xs font-medium text-zinc-900"
                data-testid="profile-username"
              >
                {user?.username || "—"}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200/70 bg-zinc-50/60 p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Role
              </div>
              <div className="mt-1 text-xs font-semibold text-zinc-900" data-testid="profile-role">
                {roleLabel}
              </div>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex items-start gap-3 border-b border-zinc-200/80 px-5 py-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                Personal Information
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Update how your name appears across the portal.
              </p>
            </div>
          </div>

          <form className="space-y-4 p-5" onSubmit={handleSubmit}>
            {error && (
              <div
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div
                className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs font-medium text-teal-800"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{success}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="profile-first-name"
                >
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

              <div className="space-y-1">
                <label
                  className="block text-xs font-medium text-zinc-700"
                  htmlFor="profile-last-name"
                >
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
            </div>

            <div className="flex justify-end border-t border-zinc-100 pt-4">
              <button
                type="submit"
                disabled={submitting || !isDirty}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/70">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                  Password &amp; Security
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Keep your account secure with a strong password.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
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
