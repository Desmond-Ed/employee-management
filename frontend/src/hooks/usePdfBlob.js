import { useEffect, useState } from "react";
import api from "../services/api";

export function usePdfBlob(endpoint) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!endpoint) {
      setBlobUrl(null);
      setError(null);
      setLoading(false);
      return undefined;
    }

    let active = true;
    let objectUrl = null;
    setLoading(true);
    setError(null);

    api
      .get(endpoint, { responseType: "blob" })
      .then((res) => {
        if (!active) return;
        const blob =
          res.data instanceof Blob
            ? res.data
            : new Blob([res.data], { type: "application/pdf" });
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (!active) return;
        setBlobUrl(null);
        setError(err?.response?.data?.detail || "Unable to load PDF payslip.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint]);

  return { blobUrl, loading, error };
}
