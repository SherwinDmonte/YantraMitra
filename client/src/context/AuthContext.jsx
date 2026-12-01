import { useCallback, useEffect, useMemo, useState } from 'react';

import { onUnauthorized } from '../lib/api';
import { toast } from '../lib/toast';
import { tokenStorage } from '../lib/tokenStorage';
import { authService } from '../services/auth.service';
import { AuthContext } from './auth-context';

/**
 * Holds the signed-in user and exposes login / register / logout.
 *
 * status:
 *  - 'loading'         restoring a saved session on first load
 *  - 'authenticated'   user is signed in
 *  - 'unauthenticated' no valid session
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (tokenStorage.get() ? 'loading' : 'unauthenticated'));

  const clearSession = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const startSession = useCallback(({ token, user: nextUser }) => {
    tokenStorage.set(token);
    setUser(nextUser);
    setStatus('authenticated');
  }, []);

  // Restore the session from a saved token on first load.
  useEffect(() => {
    if (!tokenStorage.get()) return;
    let cancelled = false;
    authService
      .me()
      .then((me) => {
        if (cancelled) return;
        setUser(me);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!cancelled) clearSession();
      });
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // Any authenticated request that comes back 401 ends the session.
  useEffect(
    () =>
      onUnauthorized(() => {
        if (!tokenStorage.get()) return;
        clearSession();
        toast.error('Your session has expired. Please sign in again.');
      }),
    [clearSession],
  );

  const login = useCallback(
    async (credentials) => {
      const result = await authService.login(credentials);
      startSession(result);
      return result.user;
    },
    [startSession],
  );

  const register = useCallback(
    async (payload) => {
      const result = await authService.register(payload);
      startSession(result);
      return result.user;
    },
    [startSession],
  );

  const logout = useCallback(() => {
    clearSession();
    toast.success('You have been signed out.');
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      login,
      register,
      logout,
      setUser,
      // Store a new token + user, e.g. after a password change (old tokens stop working).
      startSession,
    }),
    [user, status, login, register, logout, startSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
