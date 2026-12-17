import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../src/index.ts';
import { mockStorage } from '../src/services/supabase.ts';

const origin = 'https://vayuthon.genmitra.com';
const env = { EDITION_SLUG: '2026', ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', PUBLIC_SITE_URL: origin,
  ADMIN_API_TOKEN: 'test-certificate-editor-admin-token' };
const headers = { Origin: origin, Authorization: `Bearer ${env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' };
const path = '/api/admin/certificate-template';
const design = { primary: '#000000', accent: '#FF5500', paper: '#FFFFFF', elements: [],
  backgroundImage: 'data:image/png;base64,' + Buffer.alloc(132_000).toString('base64') };

test('authenticated certificate artwork saves over the standard request cap without writing event settings', async () => {
  const config = mockStorage.config;
  const originalStatus = config.status;
  const originalTemplate = config.certificate_template;
  const put = (body, requestHeaders = headers) => app.request(path, { method: 'PUT', headers: requestHeaders, body: JSON.stringify(body) }, env);
  try {
    assert.equal((await put({ certificate_template: design }, { Origin: origin })).status, 401);
    assert.equal((await put({ certificate_template: design, status: 'ARCHIVED' })).status, 400);
    assert.equal((await put({ certificate_template: { ...design, accent: 'invalid' } })).status, 400);
    const saved = await put({ certificate_template: design });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { success: true });
    assert.equal(config.status, originalStatus);
    const read = await app.request(path, { headers }, env);
    assert.equal(read.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(await read.json(), { success: true, certificate_template: design });
    const oversized = await put({ certificate_template: { ...design, backgroundImage: 'x'.repeat(5_120_001) } });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.headers.get('Access-Control-Allow-Origin'), origin);
    assert.match((await oversized.json()).error, /Reduce the background or logo/);
    assert.deepEqual(config.certificate_template, design);
  } finally {
    if (originalTemplate === undefined) delete config.certificate_template;
    else config.certificate_template = originalTemplate;
  }
});

test('ordinary oversized admin config requests stay blocked with a browser-readable error', async () => {
  for (const originHeader of [origin, 'https://untrusted.example']) {
    const response = await app.request('/api/admin/config', { method: 'PATCH', headers: { ...headers, Origin: originHeader },
      body: JSON.stringify({ unused: 'x'.repeat(102_400) }) }, env);
    assert.equal(response.status, 413);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), originHeader === origin ? origin : null);
  }
});

test('unpublished results are a normal options state but cannot be previewed or issued', async () => {
  const root = '/api/admin/credentials';
  const originalStatus = mockStorage.config.status;
  mockStorage.config.status = 'REGISTRATION_CLOSED';
  try {
    const options = await app.request(root + '/options', { headers }, env);
    assert.equal(options.status, 200);
    assert.deepEqual(await options.json(), { success: true, teams: [], awards: [],
      unavailableReason: 'Publish the official event results before issuing certificates.' });
    const scope = { kind: 'participant' };
    for (const [route, body] of [['preview', scope], ['generate', { scope, digest: '0'.repeat(64) }]]) {
      const response = await app.request(root + '/' + route, { method: 'POST', headers, body: JSON.stringify(body) }, env);
      assert.equal(response.status, 409);
    }
  } finally { mockStorage.config.status = originalStatus; }
});
