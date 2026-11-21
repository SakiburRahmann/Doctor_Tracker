'use client';

/**
 * Auth context: the single source of truth for the session.
 *
 * The credential is an HttpOnly cookie set by the API, invisible to JavaScript.
 * The UI learns who is signed in from the companion `dt_profile` cookie (display
 * claims, see lib/session.js), read synchronously, so there is no startup
 * round trip and no spinner flash. Authorization is never decided here: every
 * API call is authenticated from the signed cookie, and a 401 from any endpoint
 * ends the session from this provider, so expiry and revocation are handled
 * without a startup check.
 *
 * Why Context instead of Redux: the app has exactly one global datum (the
 * session); server data lives in page-level hooks keyed by URL params, so a
 * full store would add ceremony without value.
 */

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, useCallback } from 'react';
import { api, ApiError } from './api';
import { clearSnapshots } from './snapshot';
import {
  getProfileSnapshot,
  getServerProfileSnapshot,
  subscribeProfile,
  notifyProfileChanged,
  clearProfile,
  dropLegacyToken,
} from './session';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // useSyncExternalStore renders "signed out" on the server and re-reads the
  // cookie in the browser after hydration, so the two never disagree.
  const user = useSyncExternalStore(subscribeProfile, getProfileSnapshot, getServerProfileSnapshot);
  const status = user ? 'authenticated' : 'unauthenticated';

  useEffect(() => {
    dropLegacyToken(); // older builds stored the JWT in localStorage
  }, []);

  // Any 401 anywhere in the app ends the session.
  useEffect(() => {
    const onUnauthorized = () => {
      clearSnapshots();
      clearProfile();
      notifyProfileChanged();
    };
    window.addEventListener('dt:unauthorized', onUnauthorized);
    return () => window.removeEventListener('dt:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.post('/api/auth/login', { email, password });
    // The API has set the cookies by now; let subscribers re-read them.
    notifyProfileChanged();
    if (!getProfileSnapshot()) {
      throw new ApiError(0, 'Signed in, but the browser blocked the session cookie. Enable cookies for this site and try again.');
    }
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      /* offline: still end the session locally */
    }
    clearSnapshots();
    clearProfile();
    notifyProfileChanged();
  }, []);

  const value = useMemo(() => ({ status, user, login, logout }), [status, user, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
