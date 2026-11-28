import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { isAllowedOrigin } from '../utils/allowed-origins.ts';

const refreshCookie = 'vayuthon_refresh';
const accessCookie = 'vayuthon_browser_access';
const facultyCookie = 'vayuthon_faculty_access';
const handlePattern = /^cookie:(?:faculty:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProviderSession = { access_token: string; refresh_token?: string; expires_in: number };

export function isBrowserSessionRequest(c: Context) {
  const origin = c.req.header('Origin');
  return c.req.header('X-Requested-With') === 'XMLHttpRequest'
    && (!origin || origin === new URL(c.req.url).origin || isAllowedOrigin(origin, c.env));
}

export function canStartBrowserSession(c: Context) {
  return (!c.req.header('Origin') && !c.req.header('Sec-Fetch-Site')) || isBrowserSessionRequest(c);
}

function writeCookie(c: Context, name: string, path: string, value: string, maxAge: number) {
  const staging = c.env?.ENVIRONMENT === 'staging';
  setCookie(c, name, value, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:' || ['production', 'staging'].includes(c.env?.ENVIRONMENT),
    sameSite: staging ? 'None' : 'Strict',
    partitioned: staging,
    path,
    maxAge,
  });
  c.header('Cache-Control', 'no-store');
}

function readBoundCookie(c: Context, name: string, handle: string) {
  const value = getCookie(c, name);
  const prefix = `${handle}.`;
  return value?.startsWith(prefix) ? value.slice(prefix.length) : undefined;
}

export function isFacultySession(handle?: string) {
  return Boolean(handle?.startsWith('cookie:faculty:'));
}

export function clearFacultyCookie(c: Context) {
  writeCookie(c, facultyCookie, '/api', '', 0);
}

export function readBrowserRefresh(c: Context, handle?: string) {
  if (handle?.startsWith('cookie:')) {
    return handlePattern.test(handle) ? readBoundCookie(c, refreshCookie, handle) : undefined;
  }
  // Existing browser sessions used an unbound refresh cookie.
  const legacy = getCookie(c, refreshCookie);
  return legacy && !legacy.startsWith('cookie:') ? legacy : undefined;
}

export function hasBoundBrowserSession(c: Context) {
  return Boolean(getCookie(c, accessCookie) || getCookie(c, refreshCookie)?.startsWith('cookie:'));
}

export function clearBrowserCookies(c: Context) {
  writeCookie(c, accessCookie, '/api', '', 0);
  writeCookie(c, refreshCookie, '/api/auth', '', 0);
}

export function readSessionBearer(c: Context) {
  const authorization = c.req.header('Authorization');
  if (!authorization?.startsWith('Bearer ')) return undefined;
  const bearer = authorization.slice(7).trim();
  if (!bearer.startsWith('cookie:')) return bearer || undefined;
  c.header('Cache-Control', 'private, no-store');
  if (!handlePattern.test(bearer) || !isBrowserSessionRequest(c)) return undefined;
  if (isFacultySession(bearer)) {
    const path = c.req.path;
    if (!['/api/colleges/portal', '/api/colleges/portal/status', '/api/auth/me', '/api/auth/logout'].includes(path)) return undefined;
    return readBoundCookie(c, facultyCookie, bearer);
  }
  return readBoundCookie(c, accessCookie, bearer);
}

export function issueBrowserSession(c: Context, session: ProviderSession) {
  const handle = `cookie:${crypto.randomUUID()}`;
  writeCookie(c, accessCookie, '/api', `${handle}.${session.access_token}`, session.expires_in);
  writeCookie(c, refreshCookie, '/api/auth', session.refresh_token ? `${handle}.${session.refresh_token}` : '', session.refresh_token ? 7 * 24 * 60 * 60 : 0);
  return { handle, expires_in: session.expires_in, renewable: Boolean(session.refresh_token) };
}

export function signInSession(c: Context, session?: ProviderSession | null, allowFaculty = false) {
  c.header('Cache-Control', 'no-store');
  if (!session) return {};
  const mode = c.req.header('X-Vayuthon-Session');
  if (isBrowserSessionRequest(c)) {
    if (mode === 'cookie' || mode === 'ambassador') return issueBrowserSession(c, session);
    if (mode === 'faculty' && allowFaculty) {
      const handle = `cookie:faculty:${crypto.randomUUID()}`;
      writeCookie(c, facultyCookie, '/api', `${handle}.${session.access_token}`, session.expires_in);
      return { handle, expires_in: session.expires_in, renewable: false };
    }
  }
  return { access_token: session.access_token, expires_in: session.expires_in };
}
