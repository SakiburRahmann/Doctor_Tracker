import { NextResponse } from 'next/server';

/**
 * Server-side route gate for the authenticated area.
 *
 * Runs before any page is rendered or sent: a request without a live session
 * cookie is redirected to /login on the server, so protected HTML never reaches
 * an anonymous browser (the client-side <Protected> wrapper only decides what a
 * signed-in user sees).
 *
 * What this does and does not prove: it checks that the HttpOnly `dt_session`
 * cookie is present and unexpired. It does not verify the JWT signature (the
 * signing secret lives only on the API). That is deliberate: a forged cookie gets
 * past this gate and sees an empty page shell, but every data request is verified
 * by the API and answered with a 401, which signs the browser out again. The API
 * remains the single authority on who may read or change data.
 */
const SESSION_COOKIE = 'dt_session';

function hasLiveSession(token) {
  if (!token) return false;
  try {
    const part = token.split('.')[1];
    if (!part) return false;
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export function middleware(request) {
  if (hasLiveSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  const login = request.nextUrl.clone();
  login.pathname = '/login';
  login.search = '';
  login.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/dashboard/:path*', '/doctors/:path*', '/patients/:path*'],
};
