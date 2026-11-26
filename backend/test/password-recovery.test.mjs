import test from 'node:test';
import assert from 'node:assert/strict';
import { authRouter } from '../src/routes/auth.ts';

test('password recovery validates the form and uses only the verified user session', async (t) => {
  const calls = [];
  const user = { id: crypto.randomUUID(), email: 'squad@example.test' };
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const request = new Request(input, options);
    const path = new URL(request.url).pathname;
    calls.push(path);
    if (path === '/auth/v1/verify') {
      const { token_hash, type } = await request.json();
      assert.equal(type, 'recovery');
      if (token_hash !== 'valid-hash') {
        return Response.json({ code: 'otp_expired', msg: 'Expired' }, { status: 403 });
      }
      return Response.json({
        access_token: 'recovery-access-token', refresh_token: 'recovery-refresh-token',
        token_type: 'bearer', expires_in: 3600, user,
      });
    }
    assert.equal(path, '/auth/v1/user');
    assert.equal(request.method, 'PUT');
    assert.equal(request.headers.get('Authorization'), 'Bearer recovery-access-token');
    assert.equal((await request.json()).password, 'NewPassword123');
    return Response.json(user);
  });
  const env = { SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role', SUPABASE_ANON_KEY: 'test-anon' };
  const submit = (tokenHash, password) => authRouter.request('/recover-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokenHash, password }),
  }, env);

  assert.equal((await submit('valid-hash', 'short')).status, 400);
  assert.deepEqual(calls, []);
  const expired = await submit('expired-hash', 'NewPassword123');
  assert.equal(expired.status, 400);
  assert.match((await expired.json()).error, /invalid or has expired/);
  assert.deepEqual(calls, ['/auth/v1/verify']);
  assert.deepEqual(await (await submit('valid-hash', 'NewPassword123')).json(), { success: true });
  assert.deepEqual(calls, ['/auth/v1/verify', '/auth/v1/verify', '/auth/v1/user']);
});
