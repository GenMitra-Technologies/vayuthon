import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('Saved designs accepts artwork above 100 KB without changing authorization or other route limits', async t => {
  const env = {
    SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    EDITION_SLUG: 'fixture', ENVIRONMENT: 'test',
  };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => ({ id: role, fullName: role, role }));
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => []);
  t.mock.method(DatabaseService.prototype, 'getSquadImpersonationByToken', async () => null);
  const db = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).pathname, '/rest/v1/certificate_design_versions');
    const input = JSON.parse(init.body);
    assert.equal(input.edition_slug, 'fixture');
    assert.equal(input.name, 'Artwork draft');
    assert.equal(input.design.backgroundImage.length, artwork.length);
    return Response.json({ id: '8d8be39d-a9de-49ca-a15e-ad87a894b7a4', name: input.name });
  });
  const artwork = 'data:image/png;base64,' + 'A'.repeat(125 * 1024);
  const design = { primary: '#14161a', accent: '#dd4800', paper: '#ffffff', elements: [], backgroundImage: artwork };
  const path = '/api/admin/certificate-designs';
  const post = (role, body = design, endpoint = path) => worker.request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) },
    body: JSON.stringify({ name: 'Artwork draft', kind: 'participant', design: body }),
  }, env);

  assert.equal((await post(null)).status, 401);
  assert.equal((await post('participant')).status, 403);
  assert.equal((await post('admin', { ...design, backgroundImage: 'A'.repeat(5_200_000) })).status, 413);
  assert.equal((await post('admin', { ...design, backgroundImage: 'data:image/png;base64,' + 'A'.repeat(5_000_000) })).status, 400);
  assert.equal((await post('admin', design, '/api/admin/certificate-print/batches')).status, 413);
  assert.equal(db.mock.callCount(), 0);
  const saved = await post('admin');
  assert.equal(saved.status, 201, await saved.clone().text());
  assert.equal(saved.headers.get('cache-control'), 'private, no-store');
  assert.equal(db.mock.callCount(), 1);
});
