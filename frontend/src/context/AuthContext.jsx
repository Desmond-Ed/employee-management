import { createContext, useContext, useEffect, useState } from "react";
import * as authService from "../services/authService";

const AuthContext = createContext(null);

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
          authService.logout();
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

  function logout() {
    authService.logout();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, role: user?.role ?? null, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
