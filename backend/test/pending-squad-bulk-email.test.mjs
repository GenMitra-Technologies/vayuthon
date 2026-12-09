import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { adminRegistrationFollowUpRouter } from '../src/routes/admin-registration-follow-up.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import { processBroadcastEmails } from '../src/services/targeted-broadcasts.ts';

const env = { SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture-key', EDITION_SLUG: 'fixture' };
const digest = 'a'.repeat(32);

test('bulk preview binds a request to the admin, approved scope and the exact preview', async t => {
  const app = new Hono();
  app.use('*', async (c, next) => { c.set('user', { id: 'fixture-admin' }); await next(); });
  app.route('/admin', adminRegistrationFollowUpRouter);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (request, options) => {
    assert.equal(new URL(request).pathname, '/rest/v1/rpc/queue_pending_squad_follow_up');
    const body = JSON.parse(options.body);
    calls.push(body);
    return Response.json(body.p_digest ? { changed: true } : { count: 3, digest });
  });
  const send = body => app.request('/admin/unpaid-registrations/pending-squad/bulk-email', {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  }, env);
  const id = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  assert.equal((await send({ requestId, audience: { scope: 'selected', ids: [id] }, recipient: 'unapproved@example.test' })).status, 400);
  const audience = { scope: 'selected', ids: [id, id] };
  const response = await send({ requestId, audience });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const preview = await response.json();
  assert.equal(preview.count, 3);
  assert.equal(preview.digest, digest);
  assert.match(preview.subject, /squad registration/);
  assert.ok(preview.message && preview.link);
  assert.equal(calls[0].p_actor, 'fixture-admin');
  assert.equal(calls[0].p_edition, 'fixture');
  assert.equal(calls[0].p_digest, null);
  assert.deepEqual(calls[0].p_ids, [id]);
  assert.equal((await send({ requestId, audience, digest })).status, 409);
  assert.equal(calls[1].p_digest, digest);
  assert.equal(calls[1].p_id, requestId);
});

test('bulk dispatcher only sends individual mail to accounts still eligible, preserving existing announcements', async t => {
  const bulk = crypto.randomUUID();
  const generic = crypto.randomUUID();
  const matches = [
    { broadcast_id: bulk, email: 'eligible@example.test' },
    { broadcast_id: bulk, email: 'already-joined@example.test' },
    { broadcast_id: generic, email: 'attendee@example.test' },
  ].map(job => ({ ...job, title: 'Fixture subject', message: 'Fixture body', link: null, claimed_at: new Date().toISOString() }));
  const status = {};
  t.mock.method(globalThis, 'fetch', async (request, options) => {
    const url = new URL(request);
    if (url.pathname.endsWith('/claim_targeted_broadcast_emails')) return Response.json(matches);
    if (url.pathname.endsWith('/targeted_broadcasts')) return Response.json([
      { id: bulk, audience: { kind: 'pending_squad' } },
      { id: generic, audience: { kind: 'confirmed' } },
    ]);
    if (url.pathname.endsWith('/pending_squad_follow_up_recipients')) {
      assert.deepEqual(JSON.parse(options.body).p_emails, ['eligible@example.test', 'already-joined@example.test']);
      return Response.json([{ email: 'eligible@example.test' }]);
    }
    if (url.pathname.endsWith('/targeted_broadcast_email')) {
      assert.equal(options.method, 'PATCH');
      const email = url.searchParams.get('email').slice(3);
      status[email] = JSON.parse(options.body).status;
      return new Response(null, { status: 204 });
    }
    assert.fail(`Unexpected request: ${url.pathname}`);
  });
  const sent = [];
  t.mock.method(ReminderService.prototype, 'sendEmail', async payload => {
    sent.push([payload.to, payload.templateType]);
    return { success: true, id: 'simulated-id' };
  });
  await processBroadcastEmails(env);
  assert.deepEqual(sent, [
    ['eligible@example.test', 'pending_squad_follow_up'], ['attendee@example.test', 'targeted_broadcast'],
  ]);
  assert.deepEqual(status, {
    'eligible@example.test': 'simulated', 'already-joined@example.test': 'skipped', 'attendee@example.test': 'simulated',
  });
});
