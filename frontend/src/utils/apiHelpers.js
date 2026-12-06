import api from "../services/api";

export function unwrapRows(data) {
  return Array.isArray(data) ? data : (data?.results ?? []);
}

export async function fetchAllPages(url, maxPages = 20) {
  const collected = [];
  let nextUrl = url;
  let page = 0;

  while (nextUrl && page < maxPages) {
    const response = await api.get(nextUrl);
    collected.push(...unwrapRows(response.data));
    nextUrl = Array.isArray(response.data) ? null : (response.data?.next ?? null);
    page += 1;
  }

  return collected;
}

export function extractApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data === "string") return data;
  if (Array.isArray(data) && typeof data[0] === "string") return data[0];
  if (typeof data === "object") {
    for (const [key, value] of Object.entries(data)) {
      const prefix = key === "non_field_errors" ? "" : `${key}: `;
      if (typeof value === "string") return `${prefix}${value}`;
      if (Array.isArray(value) && typeof value[0] === "string") {
        return `${prefix}${value[0]}`;
      }
    }
  }
  return fallback;
}
