// @ts-check
/**
 * Thin REST client for the Express API.
 * - Same-origin `/api/*`: next.config rewrites it to the Express deployment, so
 *   there is no CORS preflight and no second TLS handshake per page load.
 * - Authentication is the HttpOnly session cookie the API sets at login; the
 *   browser attaches it to same-origin requests itself, so no token ever passes
 *   through (or is stored by) JavaScript.
 * - Normalises errors to a single ApiError shape ({ status, message, fieldErrors })
 * - Single fetch wrapper so retry/auth-expiry logic lives in exactly one place
 */
import { clearProfile } from './session';

const API_URL = '';

export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} message
   * @param {import('./types').FieldError[]} [fieldErrors]
   */
  constructor(status, message, fieldErrors) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors || [];
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, params?: Record<string, unknown> }} [options]
 * @returns {Promise<any>}
 */
async function request(path, { method = 'GET', body, params } = {}) {
  let url = `${API_URL}${path}`;
  if (params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
    });
    // Calendar-day filters are resolved in the user's timezone, not the server's
    // (the API runs in UTC): send the browser's offset with any date range.
    if ((qs.has('createdFrom') || qs.has('createdTo')) && !qs.has('tz')) {
      qs.append('tz', String(new Date().getTimezoneOffset()));
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }

  const headers = { 'Content-Type': 'application/json' };

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      // The app keeps its own short-lived cache (useApi); the browser HTTP cache
      // must never answer a refetch that follows a write with a stale list.
      cache: 'no-store',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new ApiError(0, 'Request timed out. Please try again.');
    }
    throw new ApiError(0, 'Cannot reach the API. Is the backend running?');
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }

  // An expired or revoked token ends the session from anywhere in the app, so
  // the auth context does not need a startup round trip to discover it.
  if (res.status === 401 && typeof window !== 'undefined' && path !== '/api/auth/login') {
    clearProfile();
    // Also clear the HttpOnly cookie server-side so route guards stop treating
    // this browser as signed in. Fire and forget: a failure changes nothing here.
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});
    window.dispatchEvent(new Event('dt:unauthorized'));
  }

  if (!res.ok || (json && json.success === false)) {
    throw new ApiError(
      res.status,
      (json && json.message) || `Request failed (${res.status})`,
      json && json.fieldErrors
    );
  }
  return json;
}

export const api = {
  /** @param {string} path @param {Record<string, unknown>} [params] */
  get: (path, params) => request(path, { params }),
  /** @param {string} path @param {unknown} [body] */
  post: (path, body) => request(path, { method: 'POST', body }),
  /** @param {string} path @param {unknown} [body] */
  put: (path, body) => request(path, { method: 'PUT', body }),
  /** @param {string} path */
  delete: (path) => request(path, { method: 'DELETE' }),
};

export default api;
