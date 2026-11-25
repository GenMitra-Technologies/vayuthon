import assert from 'node:assert/strict';
import test from 'node:test';
import { adminRouter } from '../src/routes/admin.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('complaint and coordinator action routes inherit admin authorization and keep their request contracts', async (t) => {
  const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'test-edition' };
  let role = 'volunteer';
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({
    id: 'operator', email: 'operator@example.test', fullName: 'Operator', role,
  }));
  const listComplaints = t.mock.method(DatabaseService.prototype, 'listAdminComplaints', async () => []);
  const listActions = t.mock.method(DatabaseService.prototype, 'listCoordinatorActions', async () => []);
  const request = (path, method = 'GET', body) => adminRouter.request(path, {
    method,
    headers: { Authorization: 'Bearer local-test-session', 'Content-Type': 'application/json' },
    body,
  }, env);

  assert.equal((await request('/complaints')).status, 403);
  assert.equal((await request('/complaints/report', 'PATCH', '{}')).status, 403);
  assert.equal((await request('/coordinators/example/action', 'POST', '{}')).status, 403);
  assert.equal((await request('/coordinator-actions')).status, 403);
  assert.equal(listComplaints.mock.callCount(), 0);
  assert.equal(listActions.mock.callCount(), 0);

  role = 'admin';
  const complaints = await request('/complaints?status=open&severity=high');
  assert.equal(complaints.status, 200);
  assert.deepEqual(await complaints.json(), { success: true, complaints: [] });
  assert.deepEqual(listComplaints.mock.calls[0].arguments, [
    'test-edition', { status: 'open', category: undefined, severity: 'high' },
  ]);
  const actions = await request('/coordinator-actions?coordinatorId=example');
  assert.equal(actions.status, 200);
  assert.deepEqual(await actions.json(), { success: true, actions: [] });
  assert.deepEqual(listActions.mock.calls[0].arguments, ['test-edition', 'example']);
  assert.equal((await request('/complaints/report', 'PATCH', '{')).status, 400);
  assert.equal((await request('/coordinators/example/action', 'POST', '{}')).status, 400);
});
