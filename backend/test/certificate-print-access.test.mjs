import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { CredentialsService } from '../src/services/database/credentials.ts';

test('print batch management is admin-only and sends a trusted edition, actor and bounded request', async t => {
  const env = { SUPABASE_URL: 'https://database.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key', EDITION_SLUG: 'fixture', ENVIRONMENT: 'test' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async role => role === 'preview' ? null : ({ id: role, fullName: role, role }));
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => []);
  t.mock.method(DatabaseService.prototype, 'getSquadImpersonationByToken', async role => role === 'preview' ? ({ mode:'account', targetUserId:'admin-user', targetRole:'admin' }) : null);
  let input;
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    input = JSON.parse(init.body);
    return Response.json({ id: input.p_id, name: input.p_name });
  });
  const payload = { id: 'a922458c-e91b-47c3-8bc8-9033fabbb025', kind: 'participant', name: 'First batch', quantity: 52 };
  const create = (role, body = payload) => worker.request('/api/admin/certificate-print/batches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) },
    body: JSON.stringify(body),
  }, env);

  assert.equal((await create(null)).status, 401);
  for (const role of ['participant', 'helpdesk', 'preview']) assert.equal((await create(role)).status, 403);
  assert.equal((await create('admin', { ...payload, quantity: 101 })).status, 400);
  assert.equal((await create('admin', { ...payload, edition: 'fake' })).status, 400);
  assert.equal(fetch.mock.callCount(), 0);
  const accepted = await create('super_admin');
  assert.equal(accepted.status, 201);
  assert.equal(accepted.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(input, { p_id: payload.id, p_name: payload.name, p_kind: payload.kind, p_quantity: 52,
    p_edition: 'fixture', p_design_id: null, p_actor: 'super_admin' });
});

test('public printed-code verification projects a linked credential, but not a blank or revoked one', async () => {
  let response;
  const code = 'VAY-P-0123456789ABCDEF0123';
  const svc = new CredentialsService({
    assertCanExecute() {},
    client: {
      from(table) {
        assert.equal(table, 'certificate_print_cards');
        return {
          select(fields) {
            assert.equal(fields.includes('recipient_email'), false);
            return { eq(col, id) {
              assert.equal(col, 'code');
              assert.equal(id, code);
              return { maybeSingle: async () => ({ data: response, error: null }) };
            } };
          },
        };
      },
    },
  }, {});
  response = { credential: null };
  assert.equal(await svc.getVerifiableCredentialById(code), null);
  response = { credential: { role: 'participant', recipient_name: 'Fixture QA', recipient_email: 'not-public@example.test', metadata: { certificate_type: 'participant' } } };
  const confirmed = await svc.getVerifiableCredentialById(code.toLowerCase());
  assert.equal(confirmed.recipient_name, 'Fixture QA');
  assert.equal(confirmed.valid, true);
  assert.equal(Object.hasOwn(confirmed, 'recipient_email'), false);
  response.credential.metadata.revoked_at = '2026-12-16T00:00:00Z';
  assert.equal(await svc.getVerifiableCredentialById(code), null);
});
