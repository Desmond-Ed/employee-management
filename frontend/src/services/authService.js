import api from "./api";

function decodeJwtPayload(token) {
  // Minimal, dependency-free JWT payload decode — we only ever read
  // claims the backend put there (role, email); verification happens
  // server-side on every request, this is purely for UI routing.
  const payload = token.split(".")[1];
  return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
}

export async function login(email, password) {
  const { data } = await api.post("/auth/login/", { email, password });
  localStorage.setItem("access_token", data.access);
  localStorage.setItem("refresh_token", data.refresh);
  const { role, email: tokenEmail } = decodeJwtPayload(data.access);
  return { role, email: tokenEmail };
}

export async function register(payload) {
  const { data } = await api.post("/auth/register/", payload);
  return data;
}

export async function fetchMe() {
  const { data } = await api.get("/auth/me/");
  return data;
}

export async function updateMe(payload) {
  const { data } = await api.patch("/auth/me/", payload);
  return data;
}

export async function logout() {
  const refresh = localStorage.getItem("refresh_token");
  try {
    if (refresh) {
      await api.post("/auth/logout/", { refresh });
    }
  } catch {
    // Best-effort server-side token blacklisting; always clear local session.
  } finally {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
  }
}

export function getStoredRole() {
  const token = localStorage.getItem("access_token");
  if (!token) return null;
  try {
    return decodeJwtPayload(token).role;
  } catch {
    return null;
  }
}

export function isAuthenticated() {
  return Boolean(localStorage.getItem("access_token"));
}
