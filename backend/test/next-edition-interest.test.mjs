import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';

const env = {
  ENVIRONMENT: 'test',
  SUPABASE_URL: 'https://next-edition-db.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role',
  RATE_LIMITER_5_60: { limit: async () => ({ success: true }) },
};
const path = '/api/next-edition-interest';
const adminPath = '/api/admin/next-edition-interest';
const base = { email: '  Builder@Example.Test  ', mobileNumber: ' 98765 43210 ', consentToContact: true };
const post = (input, afterEdition = '2026') => app.request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(input),
}, { ...env, EDITION_SLUG: afterEdition });

test('public interest accepts the opt-in only, scopes it server-side, and does not reveal duplicates', async t => {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.origin, env.SUPABASE_URL);
    assert.equal(url.pathname, '/rest/v1/next_edition_interest');
    assert.equal(url.searchParams.get('on_conflict'), 'after_edition_slug,email');
    assert.match(new Headers(init.headers).get('Prefer'), /resolution=ignore-duplicates/);
    assert.equal(init.method, 'POST');
    writes.push(JSON.parse(init.body));
    return new Response(null, { status: 201 });
  });
  assert.equal((await post({ ...base, consentToContact: false })).status, 400);
  assert.equal((await post({ ...base, email: 'bad address' })).status, 400);
  assert.equal((await post({ ...base, mobileNumber: undefined })).status, 400);
  assert.equal((await post({ ...base, mobileNumber: 'not-a-number' })).status, 400);
  assert.equal((await post({ ...base, afterEdition: '2027' })).status, 400);
  assert.equal((await app.request(path, { method: 'GET' }, env)).status, 404);
  assert.equal(writes.length, 0);

  for (const cohort of ['2026', '2026', '2027']) {
    const res = await post(base, cohort);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await res.json(), { success: true });
  }
  assert.deepEqual(writes.map(row => row.after_edition_slug), ['2026', '2026', '2027']);
  for (const row of writes) {
    assert.deepEqual(row, {
      after_edition_slug: row.after_edition_slug,
      email: 'builder@example.test',
      mobile_number: '+919876543210',
      consent_notice_version: 'next-edition-registration-v2',
    });
  }
});

test('only a directly signed-in administrator can read the private list', async t => {
  const breakGlass = 'Fixture-Svc_19oXJ4F2ozL6Mqk78-peCq';
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => {
    if (role === breakGlass) return null;
    return { id: role, email: role + '@example.test', role, fullName: 'Fixture User' };
  });
  t.mock.method(DatabaseService.prototype, 'getSquadImpersonationByToken', async () => null);
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => []);
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    reads++;
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.pathname, '/rest/v1/next_edition_interest');
    assert.equal(init.method, 'GET');
    assert.match(url.searchParams.get('select'), /after_edition_slug,email,mobile_number,created_at/);
    assert.equal(url.searchParams.get('offset'), '25');
    assert.equal(url.searchParams.get('limit'), '26');
    return Response.json([{ email: 'private@example.test', mobile_number: '+919876543210', after_edition_slug: '2026', created_at: '2026-12-14T17:00:00Z' }]);
  });
  const testEnv = { ...env, ADMIN_API_TOKEN: breakGlass, EDITION_SLUG: '2027' };
  const read = (token, suffix = '?page=2') => app.request(adminPath + suffix, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  }, testEnv);
  assert.equal((await read(null)).status, 401);
  assert.equal((await read('captain')).status, 403);
  assert.equal((await read(breakGlass)).status, 403);
  assert.equal((await read('admin', '?page=0')).status, 400);
  assert.equal(reads, 0);
  const res = await read('admin');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await res.json(), {
    success: true,
    entries: [{ email: 'private@example.test', mobileNumber: '+919876543210', afterEdition: '2026', joinedAt: '2026-12-14T17:00:00Z' }],
    hasMore: false,
  });
});

test('an unavailable store does not claim a signup or expose database details', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'PGRST205', message: 'private fixture details' }, { status: 404 }));
  const res = await post(base);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).success, false);
});
