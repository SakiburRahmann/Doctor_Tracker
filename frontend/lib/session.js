// @ts-check
/**
 * Client view of the cookie session.
 *
 * The real credential is the HttpOnly `dt_session` cookie, which JavaScript can
 * never read (so an XSS bug cannot steal it) and which the browser attaches to
 * every same-origin `/api/*` request on its own. What the UI can read is the
 * companion `dt_profile` cookie the API sets at login: display claims only
 * (id, name, email, role). It is a rendering hint, never an authorization
 * decision: the API authenticates every request from the signed session cookie.
 *
 * Exposed as an external store so React can read it with useSyncExternalStore:
 * the server snapshot is "signed out" and the browser re-renders with the real
 * value after hydration, which avoids a hydration mismatch.
 */

/** @typedef {import('./types').SessionUser} SessionUser */

export const PROFILE_COOKIE = 'dt_profile';
const LEGACY_TOKEN_KEY = 'dt_token';

/** @type {Set<() => void>} */
const listeners = new Set();
let lastRaw = /** @type {string | null} */ (null);
/** @type {SessionUser | null} */
let lastProfile = null;

/** @param {string} raw @returns {SessionUser | null} */
function decode(raw) {
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes));
    if (!json || typeof json.id !== 'string' || typeof json.email !== 'string') return null;
    return {
      id: json.id,
      name: typeof json.name === 'string' && json.name ? json.name : 'Administrator',
      email: json.email,
      role: typeof json.role === 'string' ? json.role : 'admin',
    };
  } catch {
    return null;
  }
}

function readRaw() {
  if (typeof document === 'undefined') return null;
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${PROFILE_COOKIE}=`));
  if (!hit) return null;
  try {
    return decodeURIComponent(hit.slice(PROFILE_COOKIE.length + 1));
  } catch {
    return null;
  }
}

/** Stable snapshot: the same object is returned until the cookie actually changes. */
export function getProfileSnapshot() {
  const raw = readRaw();
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastProfile = raw ? decode(raw) : null;
  }
  return lastProfile;
}

export const getServerProfileSnapshot = () => null;

/** @param {() => void} listener */
export function subscribeProfile(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tells subscribers the cookie changed (after login / logout / expiry). */
export function notifyProfileChanged() {
  listeners.forEach((l) => l());
}

/** Removes the readable profile cookie. (The HttpOnly one is cleared by POST /api/auth/logout.) */
export function clearProfile() {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${PROFILE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

/** Older builds kept the JWT in localStorage; remove any leftover copy. */
export function dropLegacyToken() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* storage blocked */
  }
}
