import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { requireAuth } from '../src/middleware/auth.ts';
import { authRouter } from '../src/routes/auth.ts';
import { ambassadorsRouter } from '../src/routes/ambassadors.ts';
import { DatabaseService } from '../src/services/supabase.ts';

const env = { ENVIRONMENT: 'test' };
const origin = 'https://api.example.test';
const ajax = { 'X-Requested-With': 'XMLHttpRequest' };
const handle = 'cookie:00000000-0000-4000-8000-000000000001';

test('browser refresh rotates both HttpOnly cookies and keeps provider tokens out of JSON', async t => {
  const refresh = t.mock.method(DatabaseService.prototype, 'refreshBrowserSession', async token => {
    assert.equal(token, 'previous-refresh');
    return {
      userId: 'user-id',
      session: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 },
    };
  });
  const request = headers => authRouter.request(origin + '/refresh', { method: 'POST', headers }, env);
  assert.equal((await request({ Cookie: 'vayuthon_refresh=previous-refresh' })).status, 403);
  assert.equal((await request(ajax)).status, 401);
  const bound = `vayuthon_refresh=${encodeURIComponent(handle + '.previous-refresh')}`;
  assert.equal((await request({ ...ajax, Cookie: bound })).status, 401);
  assert.equal((await request({ ...ajax, Origin: 'https://untrusted.test', Cookie: bound, Authorization: `Bearer ${handle}` })).status, 403);
  const response = await request({ ...ajax, Cookie: bound, Authorization: `Bearer ${handle}` });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const cookie of cookies) {
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(cookie.includes(part));
  }
  const body = await response.json();
  assert.match(body.session.handle, /^cookie:/);
  assert.notEqual(body.session.handle, handle);
  assert.deepEqual(body, {
    success: true, userId: 'user-id', session: { handle: body.session.handle, expires_in: 3600, renewable: true },
  });
  const decodedCookies = cookies.map(cookie => decodeURIComponent(cookie));
  assert.ok(decodedCookies.some(cookie => cookie.startsWith(`vayuthon_browser_access=${body.session.handle}.new-access;`)));
  assert.ok(decodedCookies.some(cookie => cookie.startsWith(`vayuthon_refresh=${body.session.handle}.new-refresh;`)));
  assert.equal(refresh.mock.callCount(), 1);
});

test('logout clears the renewal cookie and revokes the provider session even after access expiry', async t => {
  const tokens = [];
  t.mock.method(DatabaseService.prototype, 'revokeBrowserSession', async token => {
    tokens.push(token);
    return token === 'fresh-access';
  });
  t.mock.method(DatabaseService.prototype, 'refreshBrowserSession', async token => {
    assert.equal(token, 'previous-refresh');
    return { session: { access_token: 'fresh-access' } };
  });
  const response = await authRouter.request(origin + '/logout', {
    method: 'POST',
    headers: { ...ajax, Authorization: 'Bearer expired-access', Cookie: 'vayuthon_refresh=previous-refresh' },
  }, env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.deepEqual(tokens, ['expired-access', 'fresh-access']);
});

test('browser forms cannot create refresh-cookie sessions without the AJAX header', async () => {
  for (const [router, path] of [[authRouter, '/login'], [authRouter, '/register'], [ambassadorsRouter, '/login']]) {
    const response = await router.request(origin + path, {
      method: 'POST',
      headers: { Origin: 'https://other.example.test', 'Sec-Fetch-Site': 'same-site', 'Content-Type': 'text/plain' },
      body: '{}',
    }, env);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
});

test('logout clears the browser cookie and reports provider revocation outages', async t => {
  t.mock.method(DatabaseService.prototype, 'revokeBrowserSession', async () => { throw new Error('provider offline'); });
  const response = await authRouter.request(origin + '/logout', {
    method: 'POST',
    headers: { ...ajax, Authorization: 'Bearer current-access' },
  }, env);
  assert.equal(response.status, 503);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
});

test('browser sign-in returns a cookie reference while API sign-in still returns a Bearer token', async t => {
  t.mock.method(DatabaseService.prototype, 'signInUser', async () => ({
    user: { id: 'user-id' }, session: { access_token: 'provider-access', refresh_token: 'provider-refresh', expires_in: 3600 },
  }));
  async function signIn(headers) {
    return authRouter.request(origin + '/login', {
      method: 'POST', headers, body: JSON.stringify({ email: 'user@example.test', password: 'test-password' }),
    }, env);
  }
  const browser = await signIn({ ...ajax, 'X-Vayuthon-Session': 'cookie' });
  assert.equal(browser.status, 200);
  assert.equal(browser.headers.getSetCookie().length, 2);
  const cookieSession = (await browser.json()).session;
  assert.match(cookieSession.handle, /^cookie:/);
  assert.equal(cookieSession.access_token, undefined);
  assert.equal(cookieSession.refresh_token, undefined);

  const faculty = await signIn({ ...ajax, 'X-Vayuthon-Session': 'faculty' });
  assert.match((await faculty.json()).session.handle, /^cookie:faculty:/);
  assert.match(faculty.headers.get('Set-Cookie'), /^vayuthon_faculty_access=/);
  assert.equal(faculty.headers.getSetCookie().length, 1);

  const api = await signIn({});
  assert.equal((await api.json()).session.access_token, 'provider-access');
  assert.equal(api.headers.get('Set-Cookie'), null);
});

test('standard browser sign-in selects the faculty session for an approved SPOC', async t => {
  t.mock.method(DatabaseService.prototype, 'signInUser', async () => ({
    user: { id: 'spoc', email: 'approved-spoc@example.test' },
    session: { access_token: 'provider-access', refresh_token: 'provider-refresh', expires_in: 3600 },
  }));
  const college = t.mock.method(DatabaseService.prototype, 'hasApprovedSpocCollege', async email => {
    assert.equal(email, 'approved-spoc@example.test');
    return true;
  });
  const response = await authRouter.request(origin + '/login', {
    method: 'POST',
    headers: { ...ajax, 'X-Vayuthon-Session': 'cookie' },
    body: JSON.stringify({ email: 'approved-spoc@example.test', password: 'test-password' }),
  }, env);
  assert.equal(response.status, 200);
  assert.equal(college.mock.callCount(), 1);
  const { session } = await response.json();
  assert.match(session.handle, /^cookie:faculty:/);
  assert.equal(session.renewable, false);
  assert.equal(session.access_token, undefined);
  assert.equal(response.headers.getSetCookie().length, 1);
  assert.match(response.headers.get('Set-Cookie'), /^vayuthon_faculty_access=/);
});

test('protected routes require the matching cookie, handle and allowed browser origin', async t => {
  const lookup = t.mock.method(DatabaseService.prototype, 'getUserByToken', async token => {
    assert.equal(token, 'provider-access');
    return { id: 'user-id', role: 'captain' };
  });
  const app = new Hono();
  app.get('/api/private', requireAuth(['captain']), c => c.json({ id: c.get('user').id }));
  const request = headers => app.request(origin + '/api/private', { headers }, env);
  const cookie = `vayuthon_browser_access=${encodeURIComponent(handle + '.provider-access')}`;
  const auth = { ...ajax, Authorization: `Bearer ${handle}` };
  assert.equal((await request(auth)).status, 401);
  assert.equal((await request({ ...ajax, Cookie: cookie })).status, 401);
  assert.equal((await request({ Authorization: auth.Authorization, Cookie: cookie })).status, 401);
  assert.equal((await request({ ...auth, Origin: 'https://untrusted.test', Cookie: cookie })).status, 401);
  assert.equal((await request({ ...auth, Cookie: cookie.replace('000000000001', '000000000002') })).status, 401);
  const response = await request({ ...auth, Cookie: cookie });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(lookup.mock.callCount(), 1);
});

test('logout cannot clear tokens for a newer browser session', async () => {
  const response = await authRouter.request(origin + '/logout', {
    method: 'POST', headers: {
      ...ajax, Authorization: 'Bearer cookie:00000000-0000-4000-8000-000000000002',
      Cookie: `vayuthon_refresh=${encodeURIComponent(handle + '.previous-refresh')}`,
    },
  }, env);
  assert.equal(response.status, 409);
  assert.equal(response.headers.get('Set-Cookie'), null);
});

test('the shared login endpoint issues ambassador cookies only for approved accounts', async t => {
  let status = 'pending';
  t.mock.method(DatabaseService.prototype, 'signInUser', async () => ({
    user: { id: 'ambassador-user' },
    session: { access_token: 'provider-access', refresh_token: 'provider-refresh', expires_in: 3600 },
  }));
  t.mock.method(DatabaseService.prototype, 'getAmbassadorForAuthUser', async () => ({ status }));
  const headers = { ...ajax, 'X-Vayuthon-Session': 'ambassador' };
  const request = (router = authRouter) => router.request(origin + '/login', {
    method: 'POST', headers, body: JSON.stringify({ email: 'ambassador@example.test', password: 'test-password' }),
  }, env);

  for (const router of [authRouter, ambassadorsRouter]) {
    const response = await request(router);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
  status = 'approved';
  const response = await request();
  assert.equal(response.status, 200);
  const { session } = await response.json();
  assert.match(session.handle, /^cookie:/);
  assert.equal(session.access_token, undefined);
});

test('the Worker denies a verified token when its provider session ends', async () => {
  const { AccountsService } = await import('../src/services/database/accounts.ts');
  const userId = '00000000-0000-4000-8000-000000000001';
  const sessionId = '00000000-0000-4000-8000-000000000002';
  const makeToken = user => `header.${Buffer.from(JSON.stringify({ sub: user, session_id: sessionId })).toString('base64url')}.signature`;
  let active = true;
  let outage = false;
  let verified = true;
  let lookups = 0;
  let profileReads = 0;
  let role = 'admin';
  const service = new AccountsService({
    isLive: true,
    assertCanExecute() {},
    client: {
      auth: { getUser: async () => verified
        ? { data: { user: { id: userId, email: 'user@example.test' } } }
        : { data: { user: null }, error: { status: 401 } } },
      from: table => {
        assert.equal(table, 'profiles');
        return { select: fields => {
          assert.equal(fields, 'full_name,role');
          return { eq: (field, value) => {
            assert.deepEqual([field, value], ['id', userId]);
            return { maybeSingle: async () => {
              profileReads++;
              return { data: { full_name: 'Staff', role }, error: null };
            } };
          } };
        } };
      },
      rpc: async (name, args) => {
        assert.equal(name, 'is_auth_session_active');
        assert.deepEqual(args, { p_session_id: sessionId, p_user_id: userId });
        lookups++;
        return outage ? { data: null, error: { message: 'database unavailable' } } : { data: active };
      },
    },
  }, {});

  assert.equal((await service.getUserByToken(makeToken(userId))).role, 'admin');
  role = 'participant';
  assert.equal((await service.getUserByToken(makeToken(userId), { restoreProfile: false })).role, 'participant');
  active = false;
  assert.equal(await service.getUserByToken(makeToken(userId)), null);
  assert.equal(await service.getUserByToken(makeToken('wrong-user')), null);
  assert.equal(lookups, 3);
  verified = false;
  assert.equal(await service.getUserByToken(makeToken(userId)), null);
  assert.equal(lookups, 3);
  assert.equal(profileReads, 2);
  verified = true;
  outage = true;
  await assert.rejects(service.getUserByToken(makeToken(userId)), /Unable to verify active authentication session/);
});
