import { useAuth } from "../context/AuthContext";

const ROLE_HOME = { admin: "/admin", hr: "/hr", employee: "/employee" };

export default function UnauthorizedPage() {
  const { role } = useAuth();
  const home = ROLE_HOME[role] ?? "/login";
  return (
    <div className="center-page">
      <h1>Not authorized</h1>
      <p>You don't have access to this page.</p>
      <a href={home} style={{ marginTop: 12, fontSize: 13, color: "var(--ledger)" }}>
        Back to your workspace
      </a>
    </div>
  );
}
