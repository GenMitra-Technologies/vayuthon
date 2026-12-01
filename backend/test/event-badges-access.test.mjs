import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';

test('badge desk grants arrivals staff initial assignment and reserves corrections for supervisors', async t => {
  const person = '00000000-0000-4000-8000-000000000001';
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => ({ id: role, fullName: role, role }));
  // The live-looking test URL makes DatabaseService use its live path. Model
  // the staged migration state explicitly so primary roles remain checkable.
  t.mock.method(DatabaseService.prototype, 'getStaffRoleGrants', async () => {
    throw { code: 'PGRST205', message: 'staff_role_grants table is not available' };
  });
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => {
    throw { code: 'PGRST205', message: 'staff_role_grants table is not available' };
  });
  const rpc = t.mock.method(globalThis, 'fetch', async () => Response.json(true));
  const envForRequest = { ...env, ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true' };
  const change = (role, body) => worker.request('/api/event-badges/1/change', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) },
    body: JSON.stringify(body),
  }, envForRequest);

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
    assert.equal((await worker.request('/api/admin/badges', { headers: { Authorization: `Bearer ${role}` } }, envForRequest)).status, 403);
  }
  assert.equal((await change('coordinator', { action: 'assign', expected: person, participant: person })).status, 200);
  assert.equal((await change('coordinator', { action: 'void', expected: person })).status, 200);
  assert.equal(rpc.mock.callCount(), 5);
});

test('badge design stores duplex options and accepts embedded raster logos only', async t => {
  const { defaultBadgeLayout, defaultBadgeBack, badgeBackgroundRect } = await import('../../shared/event-badges.ts');
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({ id: 'admin', fullName: 'Admin', role: 'admin' }));
  let stored;
  const raster = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jnioAAAAASUVORK5CYII=';
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    stored = JSON.parse(init.body).layout;
    return new Response(null, { status: 201 });
  });
  const layout = {
    ...defaultBadgeLayout,
    flip: 'short-edge',
    bleed: true,
    gap: 12,
    frame: '#17243a',
    qrStyle: { ink: '#111111', paper: '#ffffff', caption: true },
    textLayers: [{
      id: '00000000-0000-4000-8000-000000000123', side: 'back', x: 10, y: 5,
      size: 4, text: 'Badge {{serial}}', font: 'Georgia', width: 38, autoFit: true,
    }],
    back: { ...defaultBadgeBack, text: 'Welcome' },
    artwork: { front: { source: raster, mode: 'template', ...badgeBackgroundRect.template } },
    logos: [{ kind: 'sponsor', side: 'back', name: 'Sponsor', source: raster, x: 10, y: 5, width: 25, height: 10 }],
  };
  const save = value => worker.request('/api/admin/badges/design', {
    method: 'PUT', headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  }, env);
  assert.equal((await save(layout)).status, 200);
  assert.deepEqual(stored, layout);
  assert.equal((await save({ ...layout, logos: [{ ...layout.logos[0], source: 'data:image/svg+xml;base64,PHN2Zy8+' }] })).status, 400);
  assert.equal((await save({ ...layout, logos: [{ ...layout.logos[0], x: 99 }] })).status, 400);
  assert.equal((await save({ ...layout, qrStyle: { ...layout.qrStyle, ink: '#ffffff' } })).status, 400);
});
