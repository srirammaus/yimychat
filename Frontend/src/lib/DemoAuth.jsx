import { createContext, useContext, useEffect, useState } from 'react';
import { localAuth } from '@/lib/localAuth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setLoading] = useState(true);
  useEffect(() => { localAuth.me().then(setUser).finally(() => setLoading(false)); }, []);
  const login = async (email) => { const next = await localAuth.login(email); setUser(next); return next; };
  const register = async (email) => { const next = await localAuth.register(email); setUser(next); return next; };
  const logout = () => { localAuth.logout(); setUser(null); window.location.assign('/login'); };
  const checkUserAuth = async () => { const next = await localAuth.me(); setUser(next); return next; };
  const navigateToLogin = () => window.location.assign('/login');
  return <AuthContext.Provider value={{ user, login, register, logout, isAuthenticated: Boolean(user), isLoadingAuth, isLoadingPublicSettings: false, authError: null, appPublicSettings: null, authChecked: !isLoadingAuth, checkUserAuth, checkAppState: checkUserAuth, navigateToLogin }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
