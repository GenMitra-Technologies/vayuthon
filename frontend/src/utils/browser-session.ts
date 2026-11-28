import { resolveApiBase } from './api-base';

const tokenKey = 'vayuthon_token';
const facultySessionKey = 'vayuthon_spoc_session';
const accountKey = 'vayuthon_user';
const sessionLock = 'vayuthon-session-renewal';
const renewableKey = 'vayuthon_session_renewable';
const sessionIdKey = 'vayuthon_browser_session_id';

type SessionResponse = { handle?: unknown; renewable?: boolean };

export function browserSessionReference(session?: SessionResponse | null): string | undefined {
  if (typeof session?.handle === 'string' && /^cookie:(?:faculty:)?[0-9a-f-]{36}$/i.test(session.handle)) return session.handle;
}

export function isFacultySessionReference(reference: string) {
  return reference.startsWith('cookie:faculty:');
}

export function readFacultySessionReference() {
  const reference = browserSessionReference({ handle: localStorage.getItem(facultySessionKey) });
  return reference && isFacultySessionReference(reference) ? reference : null;
}

export function clearFacultySessionReference(reference: string) {
  if (readFacultySessionReference() === reference) localStorage.removeItem(facultySessionKey);
}

// Existing workspaces pass a session reference in Authorization. Only a
// cookie reference on the configured API origin opts into cookie transport.
if (typeof window !== 'undefined') {
  const browserFetch = window.fetch;
  window.fetch = (input, init) => {
    const request = input instanceof Request ? input : null;
    const headers = new Headers(init?.headers ?? request?.headers);
    if (headers.get('Authorization')?.startsWith('Bearer cookie:')) {
      const url = new URL(request?.url ?? String(input), window.location.href);
      const apiOrigin = new URL(resolveApiBase() || window.location.origin, window.location.origin).origin;
      if (url.origin === apiOrigin && url.pathname.startsWith('/api/')) {
        headers.set('X-Requested-With', 'XMLHttpRequest');
        return browserFetch.call(window, input, { ...init, headers, credentials: 'include', cache: 'no-store' });
      }
    }
    return browserFetch.call(window, input, init);
  };
}

function saveBrowserSession(accessToken: string, account: { id?: string }, renewable = false) {
  localStorage.setItem(accountKey, JSON.stringify(account));
  localStorage.setItem(sessionIdKey, crypto.randomUUID());
  if (renewable) localStorage.setItem(renewableKey, 'true');
  else localStorage.removeItem(renewableKey);
  localStorage.setItem(tokenKey, accessToken);
}

let localSessionQueue = Promise.resolve();

async function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  if (navigator.locks) return await navigator.locks.request(sessionLock, operation);
  const next = localSessionQueue.then(operation);
  localSessionQueue = next.then(() => {}, () => {});
  return next;
}

export function requestBrowserSignIn(
  apiBase: string,
  path: '/api/auth/login' | '/api/auth/register',
  body: object,
  mode: 'cookie' | 'ambassador' | 'faculty' = 'cookie',
) {
  return withSessionLock(async () => {
    const response = await fetch(`${apiBase}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Vayuthon-Session': mode },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    const reference = browserSessionReference(data.session);
    if (response.ok && data.success && reference) {
      if (isFacultySessionReference(reference)) {
        localStorage.setItem(facultySessionKey, reference);
      } else if (mode !== 'faculty') {
        if (typeof data.user?.id !== 'string') throw new Error('The sign-in response was incomplete. Try again.');
        saveBrowserSession(reference, data.user, data.session.renewable === true);
      }
    }
    return { response, data, reference };
  });
}

export function clearBrowserSession() {
  localStorage.removeItem(renewableKey);
  localStorage.removeItem(sessionIdKey);
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(accountKey);
  for (let index = sessionStorage.length - 1; index >= 0; index--) {
    const key = sessionStorage.key(index);
    if (key?.startsWith('vayuthon_conduct_pending:')) sessionStorage.removeItem(key);
  }
}

export function openDashboardSignIn() {
  const { pathname, search, hash } = window.location;
  window.location.replace(`/login/?redirect=${encodeURIComponent(pathname + search + hash)}`);
}

function browserSessionIdentity(): string | null {
  const sessionId = localStorage.getItem(sessionIdKey);
  if (sessionId) return sessionId;
  try {
    return JSON.parse(localStorage.getItem(accountKey) || 'null')?.id ?? localStorage.getItem(tokenKey);
  } catch {
    return localStorage.getItem(tokenKey);
  }
}

async function endBrowserSession(apiBase: string): Promise<boolean> {
  const knownSession = browserSessionIdentity();
  try {
    return await withSessionLock(async () => {
      // A sign-in that completed ahead of this logout owns the new cookie.
      if (browserSessionIdentity() !== knownSession) return true;
      const token = localStorage.getItem(tokenKey);
      clearBrowserSession();
      const response = await fetch(`${apiBase}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    });
  } catch {
    if (browserSessionIdentity() === knownSession) clearBrowserSession();
    return false;
  }
}

export async function signOutAndOpenLogin(apiBase: string) {
  const revoked = await endBrowserSession(apiBase);
  window.location.replace(revoked ? '/login/' : '/login/?signout=incomplete');
}

export async function upgradeLegacyBrowserSession(apiBase: string, token: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return token;
  const identity = browserSessionIdentity();
  const renewed = await renewBrowserSession(apiBase, token);
  if (renewed) return renewed;
  const current = localStorage.getItem(tokenKey);
  return current?.startsWith('cookie:') && browserSessionIdentity() === identity ? current : token;
}

// null means the session ended. undefined is a retryable verification failure.
export async function renewBrowserSession(apiBase: string, previousToken: string): Promise<string | null | undefined> {
  async function refresh() {
    const current = localStorage.getItem(tokenKey);
    if (current !== previousToken) return undefined;
    if (localStorage.getItem(renewableKey) !== 'true') return null;
    try {
      const account = JSON.parse(localStorage.getItem(accountKey) || 'null');
      const response = await fetch(`${apiBase}/api/auth/refresh`, {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest', Authorization: `Bearer ${previousToken}` },
        signal: AbortSignal.timeout(10000),
      });
      if (localStorage.getItem(tokenKey) !== previousToken) return undefined;
      if (response.status === 401) return null;
      if (!response.ok) return undefined;
      const data = await response.json();
      if (localStorage.getItem(tokenKey) !== previousToken) return undefined;
      if (!account?.id || data.userId !== account.id) return null;
      const reference = browserSessionReference(data.session);
      if (!reference || (previousToken.startsWith('cookie:') && !reference.startsWith('cookie:'))) return undefined;
      localStorage.setItem(tokenKey, reference);
      return reference;
    } catch {
      return undefined;
    }
  }
  return withSessionLock(refresh);
}
