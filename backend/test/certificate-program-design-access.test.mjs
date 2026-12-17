import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('custom editor is private, validates artwork, and rejects stale edits', async t => {
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture', EDITION_SLUG: 'fixture', ENVIRONMENT: 'test' };
  const id = 'ac29bdea-503a-4046-ad1f-dc6e5a7d27dd';
  const path = `/api/admin/certificate-programs/${id}/design`;
  const design = { primary: '#123456', accent: '#123456', paper: '#ffffff', elements: [],
    backgroundImage: 'data:image/png;base64,' + 'A'.repeat(130_000) };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => ({ id: role, fullName: role, role }));
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => []);
  t.mock.method(DatabaseService.prototype, 'getSquadImpersonationByToken', async () => null);
  const get = t.mock.method(DatabaseService.prototype, 'getCertificateProgramDesign', async (edition, program) => {
    assert.equal(edition, 'fixture'); assert.equal(program, id);
    return { program: { revision: 4 }, design };
  });
  const save = t.mock.method(DatabaseService.prototype, 'saveCertificateProgramDesign', async (edition, program, revision, submitted, actor) => {
    assert.equal(edition, 'fixture'); assert.equal(program, id); assert.equal(actor, 'admin');
    assert.deepEqual(submitted, design);
    return revision === 4 ? 5 : null;
  });
  const request = (role, body) => worker.request(path, {
    method: body ? 'PUT' : 'GET',
    headers: { ...(role ? { Authorization: `Bearer ${role}` } : {}), 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, env);

  assert.equal((await request(null)).status, 401);
  assert.equal((await request('participant')).status, 403);
  assert.equal((await request('participant', { revision: 4, design })).status, 403);
  assert.equal((await request('admin', { revision: 4, design: { ...design, primary: 'wrong' } })).status, 400);
  assert.equal((await request('admin', { revision: 4, design: { ...design, title: 'A'.repeat(5_200_000) } })).status, 413);
  assert.equal(get.mock.callCount(), 0);
  assert.equal(save.mock.callCount(), 0);
  const loaded = await request('admin');
  assert.equal(loaded.status, 200);
  assert.equal(loaded.headers.get('cache-control'), 'private, no-store');
  assert.equal((await request('admin', { revision: 3, design })).status, 409);
  const result = await request('admin', { revision: 4, design });
  assert.equal(result.status, 200, await result.clone().text());
  assert.deepEqual(await result.json(), { success: true, revision: 5 });
});
