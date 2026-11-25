import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('badge desk grants arrivals staff initial assignment and reserves corrections for supervisors', async t => {
  const person = '00000000-0000-4000-8000-000000000001';
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => ({ id: role, fullName: role, role }));
  t.mock.method(DatabaseService.prototype, 'getStaffRoleGrants', async () => []);
  const rpc = t.mock.method(globalThis, 'fetch', async () => Response.json(true));
  const change = (role, body) => app.request('/api/event-badges/1/change', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) },
    body: JSON.stringify(body),
  }, env);

  assert.equal((await change(null, {})).status, 401);
  for (const role of ['participant', 'judge', 'helpdesk']) {
    assert.equal((await change(role, { action: 'assign', expected: null, participant: person })).status, 403);
  }
  for (const role of ['volunteer', 'onboarder']) {
    assert.equal((await change(role, { action: 'assign', expected: person, participant: person })).status, 403);
    assert.equal((await change(role, { action: 'replace', expected: person, replacement: 'VAY-0002' })).status, 403);
    assert.equal((await change(role, { action: 'void', expected: null })).status, 403);
  }
  assert.equal(rpc.mock.callCount(), 0);
  for (const role of ['volunteer', 'onboarder', 'coordinator']) {
    assert.equal((await change(role, { action: 'assign', expected: null, participant: person })).status, 200);
    assert.equal((await app.request('/api/admin/badges', { headers: { Authorization: `Bearer ${role}` } }, env)).status, 403);
  }
  assert.equal((await change('coordinator', { action: 'assign', expected: person, participant: person })).status, 200);
  assert.equal((await change('coordinator', { action: 'void', expected: person })).status, 200);
  assert.equal(rpc.mock.callCount(), 5);
});
