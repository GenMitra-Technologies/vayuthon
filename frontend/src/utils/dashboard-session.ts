import { renewBrowserSession } from './browser-session';

export function monitorDashboardSession(apiBase: string, token: string, expire: () => void, renew: (token: string) => void) {
  const apiOrigin = new URL(apiBase || window.location.origin, window.location.origin).origin;
  const sessionUrl = `${apiBase}/api/auth/me`;
  const originalFetch = window.fetch;
  const controller = new AbortController();
  const authorization = `Bearer ${token}`;
  const account = localStorage.getItem('vayuthon_user');
  let lastVerification = performance.now();
  let verification: Promise<string | undefined> | undefined;

  function verify(): Promise<string | undefined> | undefined {
    if (controller.signal.aborted || localStorage.getItem('vayuthon_token') !== token) return;
    // A protected API may use 401 or 403 for a failed operation or role check.
    // Only the session endpoint decides whether the signed-in account is gone.
    if (verification) return verification;
    lastVerification = performance.now();
    verification = originalFetch.call(window, sessionUrl, {
      headers: { Authorization: authorization },
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    })
      .then(async response => {
        if (response.status !== 401 || controller.signal.aborted) return undefined;
        const next = await renewBrowserSession(apiBase, token);
        if (controller.signal.aborted) return undefined;
        if (next === null && localStorage.getItem('vayuthon_token') === token) expire();
        if (next) renew(next);
        return next || undefined;
      })
      .catch(() => undefined)
      .finally(() => { verification = undefined; });
    return verification;
  }

  const monitoredFetch: typeof fetch = async (input, init) => {
    const response = await originalFetch.call(window, input, init);
    if (response.status !== 401 && response.status !== 403) return response;
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input), window.location.href);
    const headers = new Headers(init?.headers ?? request?.headers);
    // Auth requests own their failure handling and may already hold the renewal lock.
    if (url.origin === apiOrigin && url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/')
      && headers.get('Authorization') === authorization) {
      const next = await verify();
      const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
      if (next && (method === 'GET' || method === 'HEAD')) {
        headers.set('Authorization', `Bearer ${next}`);
        return originalFetch.call(window, input, { ...init, headers });
      }
    }
    return response;
  };
  window.fetch = monitoredFetch;

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && performance.now() - lastVerification >= 60_000) void verify();
  };
  function syncStoredSession() {
    const currentToken = localStorage.getItem('vayuthon_token');
    if (!currentToken) expire();
    else if (currentToken !== token) {
      if (account === localStorage.getItem('vayuthon_user')) renew(currentToken);
      else window.location.reload();
    } else void verify();
  }
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) syncStoredSession();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === localStorage && (event.key === 'vayuthon_token' || event.key === null)) syncStoredSession();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('storage', onStorage);
  const interval = window.setInterval(onVisibilityChange, 15_000);

  return () => {
    controller.abort();
    if (window.fetch === monitoredFetch) window.fetch = originalFetch;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('storage', onStorage);
    window.clearInterval(interval);
  };
}
