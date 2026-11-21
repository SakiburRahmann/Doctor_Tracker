/**
 * Cookie session helpers.
 *
 * Two cookies are set at login:
 *   dt_session  HttpOnly JWT. JavaScript can never read it, so an XSS bug cannot
 *               steal the token. The API reads it (or an Authorization header).
 *   dt_profile  Non-secret display claims (id, name, email, role) so the UI can
 *               paint the user chip without a round trip. Never trusted for
 *               authorization: every request is still authenticated from the
 *               signed session cookie.
 *
 * SameSite=Lax keeps the cookies off cross-site POST/PUT/DELETE (the CSRF
 * vectors) while still letting a normal link into the app arrive signed in.
 * The browser only ever talks to the API through the frontend's own origin
 * (next.config rewrite), so the cookies are first-party.
 */
const SESSION_COOKIE = 'dt_session';
const PROFILE_COOKIE = 'dt_profile';

function parseCookies(header = '') {
  const out = {};
  String(header)
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i < 0) return;
      const key = part.slice(0, i).trim();
      if (!key || key in out) return;
      try {
        out[key] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        /* ignore malformed value */
      }
    });
  return out;
}

function readSessionCookie(req) {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE] || null;
}

function serialize(name, value, { maxAge, httpOnly }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (httpOnly) parts.push('HttpOnly');
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

function setSessionCookies(res, token, profile, maxAgeSeconds) {
  const maxAge = Math.max(1, Math.floor(maxAgeSeconds));
  const encodedProfile = Buffer.from(JSON.stringify(profile), 'utf8').toString('base64url');
  res.append('Set-Cookie', serialize(SESSION_COOKIE, token, { maxAge, httpOnly: true }));
  res.append('Set-Cookie', serialize(PROFILE_COOKIE, encodedProfile, { maxAge, httpOnly: false }));
}

function clearSessionCookies(res) {
  res.append('Set-Cookie', serialize(SESSION_COOKIE, '', { maxAge: 0, httpOnly: true }));
  res.append('Set-Cookie', serialize(PROFILE_COOKIE, '', { maxAge: 0, httpOnly: false }));
}

module.exports = {
  SESSION_COOKIE,
  PROFILE_COOKIE,
  parseCookies,
  readSessionCookie,
  setSessionCookies,
  clearSessionCookies,
};
