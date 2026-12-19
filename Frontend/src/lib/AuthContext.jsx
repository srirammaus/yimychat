import { createContext, useContext, useEffect, useState } from "react";
import { demo, request } from "./yimy/apiClient";
import { AuthProvider as DemoProvider, useAuth as useDemoAuth } from "./DemoAuth";

const AuthContext = createContext(null);

function LiveProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request("/auth/me", { signal: controller.signal }).then(account => {
      setUser({ ...account, full_name: account.display_name });
    }).catch(reason => {
      if (!controller.signal.aborted && reason.status !== 401) setError("Cannot reach the YimyChat API.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  async function logout() {
    try {
      await request("/auth/logout", { method: "POST" });
      window.location.replace("/login");
    } catch {
      setError("Sign out failed. Check your connection and retry.");
    }
  }
  if (error) return <p className="m-10">{error} <button onClick={() => location.reload()}>Reload</button></p>;
  return <AuthContext.Provider value={{ user, logout, isLoadingAuth: loading, isAuthenticated: !!user }}>
    {children}
  </AuthContext.Provider>;
}

export const AuthProvider = demo ? DemoProvider : LiveProvider;
export const useAuth = demo ? useDemoAuth : function useLiveAuth() { return useContext(AuthContext); };
