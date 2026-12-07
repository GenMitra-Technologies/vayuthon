import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { mentorRouter } from '../src/routes/mentor.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { consentTestSalt, requiredConsents } from './fixtures/dpdp.mjs';

const env = {
  ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', CONSENT_HASH_SALT: consentTestSalt,
};

test('private advisory notes persist for the authenticated assigned mentor, including clearing', async () => {
  const db = new DatabaseService(env);
  const app = new Hono();
  app.route('/api/mentor', mentorRouter);
  const create = (name, role) => db.signUpUser({
    email: name.toLowerCase().replaceAll(' ', '-') + '@example.test', password: 'fixture-password-123', fullName: name, consents: requiredConsents, role,
  });
  const [first, second, admin] = await Promise.all([create('Mentor Alpha', 'mentor'), create('Mentor Beta', 'mentor'), create('Control Admin', 'admin')]);
  const teamId = crypto.randomUUID();
  await db.assignStaffToTeam(teamId, first.user.id, 'mentor', admin.user.id);
  await db.assignStaffToTeam(teamId, second.user.id, 'mentor', admin.user.id);
  const send = (actor, path = '', payload) => app.request('/api/mentor/notes' + path, {
    headers: { Authorization: `Bearer ${actor.session.access_token}`, 'Content-Type': 'application/json' },
    ...(payload !== undefined ? { method: 'PATCH', body: JSON.stringify(payload) } : {}),
  }, env);
  const path = '/' + teamId;
  const saved = await send(first, path, { note: ' First fixture note. ' });
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await saved.json(), { success: true, teamId, note: 'First fixture note.' });
  assert.deepEqual((await (await send(first)).json()).notes, [{ teamId, note: 'First fixture note.' }]);
  assert.deepEqual((await (await send(second)).json()).notes, []);
  assert.equal((await send(admin)).status, 403);
  assert.equal((await send(second, path, { note: 'Separate second note.' })).status, 200);
  assert.deepEqual((await (await send(first)).json()).notes, [{ teamId, note: 'First fixture note.' }]);
  assert.equal((await send(first, path, { note: 'x'.repeat(2001) })).status, 400);
  assert.equal((await send(first, path, { note: '' })).status, 200);
  assert.deepEqual((await (await send(first)).json()).notes, [{ teamId, note: '' }]);
  await db.removeStaffAssignment(teamId, first.user.id, 'mentor');
  assert.deepEqual((await (await send(first)).json()).notes, []);
  assert.equal((await send(first, path, { note: 'No longer assigned.' })).status, 404);
  assert.deepEqual((await (await send(second)).json()).notes, [{ teamId, note: 'Separate second note.' }]);
});
