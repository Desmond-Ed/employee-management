/** Small shared loading/error wrapper so each dashboard doesn't repeat
 * the same three-way branch. Intentionally minimal — no spinner
 * animation library, just a plain state message, consistent with the
 * ledger/record aesthetic (calm, not flashy). */
export default function DataState({ loading, error, children }) {
  if (loading) {
    return <div className="empty-state">Loading…</div>;
  }
  if (error) {
    return (
      <div className="empty-state" style={{ color: "var(--rose)" }}>
        Couldn't load this data. {error.response?.status === 403 ? "You don't have access to this." : "Try refreshing."}
      </div>
    );
  }
  return children;
}
