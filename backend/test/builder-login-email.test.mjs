import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { authRouter } from '../src/routes/auth.ts';
import { DatabaseService } from '../src/services/supabase.ts';

const app = new Hono();
app.route('/api/auth', authRouter);
const env = { ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', BUILDER_LOGIN_EMAIL_CHANGE_ENABLED: 'true' };
const builder = { id: 'builder-fixture', email: 'old@example.test', fullName: 'Fixture Builder', role: 'captain' };
let address = 1;
function request(payload, { enabled = true, browser = true, authenticated = true } = {}) {
  const headers = {
    'content-type': 'application/json', 'cf-connecting-ip': `192.0.2.${address++}`,
    ...(browser ? { origin: 'https://example.test', 'X-Requested-With': 'XMLHttpRequest' } : {}),
    ...(authenticated ? { authorization: 'Bearer fixture' } : {}),
  };
  return app.request('https://example.test/api/auth/login-email', { method: 'POST', headers, body: JSON.stringify(payload) },
    { ...env, BUILDER_LOGIN_EMAIL_CHANGE_ENABLED: String(enabled) });
}

test('login email change requires the signed-in builder’s identity and returns pending only', async t => {
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => builder);
  const service = t.mock.method(DatabaseService.prototype, 'requestLoginEmailChange', async () => 'pending');
  const response = await request({ newEmail: ' New@Example.Test ', password: 'fixture-local-password' });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { success: true, status: 'pending_confirmation' });
  assert.deepEqual(service.mock.calls[0].arguments, [{
    userId: builder.id, currentEmail: builder.email, newEmail: 'new@example.test', password: 'fixture-local-password',
  }]);
});

test('login email change is unavailable to impersonation, disabled rollout and unauthenticated requests', async t => {
  const lookup = t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => builder);
  t.mock.method(DatabaseService.prototype, 'getSquadImpersonationByToken', async () => ({
    mode: 'account', targetUserId: builder.id, targetEmail: builder.email, targetRole: 'captain',
  }));
  const service = t.mock.method(DatabaseService.prototype, 'requestLoginEmailChange', async () => 'pending');
  const body = { newEmail: 'new@example.test', password: 'fixture-local-password' };
  assert.equal((await request(body, { enabled: false })).status, 503);
  assert.equal((await request(body, { browser: false })).status, 403);
  assert.equal((await request(body, { authenticated: false })).status, 401);
  assert.equal((await request({ ...body, userId: 'someone-else' })).status, 400);
  lookup.mock.mockImplementation(async () => null);
  assert.equal((await request(body)).status, 403);
  assert.equal(service.mock.callCount(), 0);
});
