import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import { mentorRouter } from '../src/routes/mentor.ts';
import { volunteerRouter } from '../src/routes/volunteer.ts';
import { coordinatorRouter } from '../src/routes/coordinator.ts';
import { consentTestSalt } from './fixtures/dpdp.mjs';

const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', ENVIRONMENT: 'test', CONSENT_HASH_SALT: consentTestSalt, EDITION_SLUG: '2026' };
const app = new Hono();
app.route('/api/mentor', mentorRouter);
app.route('/api/volunteer', volunteerRouter);
app.route('/api/coordinator', coordinatorRouter);
async function account(role) {
  const db = new DatabaseService(env);
  const result = await db.signUpUser({ email: role + '_' + crypto.randomUUID() + '@example.com', password: 'StaffPassword123!', fullName: 'Test Staff', role });
  return { db, id: result.user.id, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + result.session.access_token } };
}
test('Mentor invalid resolution payload never reaches mutation', async () => {
  const { headers } = await account('mentor');
  const original = DatabaseService.prototype.resolveMentorTicket;
  let calls = 0;
  DatabaseService.prototype.resolveMentorTicket = async function () { calls++; return {}; };
  try {
    for (const body of ['null', '{"resolutionNotes":42}', '{']) {
      const res = await app.request('/api/mentor/tickets/test/resolve', { method: 'PATCH', headers, body }, env);
      assert.equal(res.status, 400);
    }
    assert.equal(calls, 0);
    const valid = await app.request('/api/mentor/tickets/test/resolve', { method: 'PATCH', headers, body: '{}' }, env);
    assert.equal(valid.status, 200);
    assert.equal(calls, 1);
  } finally { DatabaseService.prototype.resolveMentorTicket = original; }
});
test('Volunteer null check-in payload returns 400', async () => {
  const { headers } = await account('volunteer');
  const res = await app.request('/api/volunteer/checkin-token', { method: 'POST', headers, body: 'null' }, env);
  assert.equal(res.status, 400);
});
test('Coordinator inherited content keys return 404', async () => {
  const { db, id, headers } = await account('coordinator');
  await db.setCoordinatorCapabilities(id, { canManageOperations: false, canManageContent: true });
  for (const key of ['constructor', 'toString', '__proto__']) {
    const get = await app.request('/api/coordinator/content/' + key, { headers }, env);
    assert.equal(get.status, 404);
    const patch = await app.request('/api/coordinator/content/' + key + '/test', { method: 'PATCH', headers, body: '{"isActive":true}' }, env);
    assert.equal(patch.status, 404);
  }
});
