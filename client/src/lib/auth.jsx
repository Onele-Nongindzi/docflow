import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) return;
    api('/auth/me')
      .then(setUser)
      .catch(logout)
      .finally(() => setLoading(false));
  }, [logout]);

  const refreshUser = useCallback(() => api('/auth/me').then(setUser).catch(() => {}), []);

  const signIn = async (path, payload) => {
    const { token, user } = await api(path, { method: 'POST', body: payload });
    tokenStore.set(token);
    setUser(user);
  };

  const value = {
    user,
    loading,
    isReviewer: user?.role === 'approver' || user?.role === 'admin',
    isAdmin: user?.role === 'admin',
    login: (email, password) => signIn('/auth/login', { email, password }),
    register: (data) => signIn('/auth/register', data),
    logout,
    refreshUser,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
