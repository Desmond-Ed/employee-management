import { useEffect, useState } from "react";
import api from "../services/api";

/**
 * Fetches GET /api/v1/dashboard/summary/ — the single role-branching
 * endpoint built in Phase 8 (apps/reports/dashboard.py). The response
 * shape differs by role ({role: "admin"|"hr"|"employee", ...}); each
 * dashboard component reads the fields relevant to its own role and
 * ignores the rest, rather than this hook trying to normalize three
 * different shapes into one.
 */
export function useDashboardSummary() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.get("/dashboard/summary/");
        if (!cancelled) setData(data);
      } catch (err) {
        if (!cancelled) setError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, loading, error };
}
