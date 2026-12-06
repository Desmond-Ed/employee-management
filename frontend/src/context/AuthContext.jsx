import { useEffect, useState } from "react";
import * as authService from "../services/authService";
import { AuthContext } from "./sessionContext";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // { id, email, role, ... }
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function bootstrap() {
      if (authService.isAuthenticated()) {
        try {
          const me = await authService.fetchMe();
          setUser(me);
        } catch {
          await authService.logout();
        }
      }
      setLoading(false);
    }
    bootstrap();
  }, []);

  async function login(email, password) {
    await authService.login(email, password);
    const me = await authService.fetchMe();
    setUser(me);
    return me;
  }

  function updateUser(nextUser) {
    setUser((prev) => (prev ? { ...prev, ...nextUser } : nextUser));
  }

  async function refreshUser() {
    const me = await authService.fetchMe();
    setUser(me);
    return me;
  }

  function logout() {
    const logoutPromise = authService.logout();
    setUser(null);
    return logoutPromise;
  }

  return (
    <AuthContext.Provider
      value={{ user, role: user?.role ?? null, loading, login, logout, updateUser, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}
