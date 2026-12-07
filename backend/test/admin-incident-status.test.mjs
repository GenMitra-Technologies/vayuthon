import assert from 'node:assert/strict';
import test from 'node:test';
import { adminRouter } from '../src/routes/admin.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('admin status-only incident updates preserve an existing resolution note', async (t) => {
  const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'test-edition' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({
    id: 'operator', email: 'operator@example.test', fullName: 'Operator', role: 'admin',
  }));
  const row = { id: 'fixture-incident', status: 'resolved', resolution_note: 'Desk inspected and reopened.' };
  t.mock.method(DatabaseService.prototype, 'updateOperationalIncident', async (id, updates) => {
    assert.equal(id, row.id);
    return Object.assign(row, updates);
  });
  const request = (fields) => adminRouter.request('/coordinator-incidents/fixture-incident', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer local-test-session', 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  }, env);

  const changed = await request({ status: 'open' });
  assert.equal(changed.status, 200);
  assert.deepEqual(await changed.json(), { success: true, incident: {
    id: row.id, status: 'open', resolution_note: 'Desk inspected and reopened.',
  } });
  const cleared = await request({ status: 'open', resolutionNote: '' });
  assert.equal(cleared.status, 200);
  assert.equal((await cleared.json()).incident.resolution_note, null);
});
