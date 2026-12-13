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

test('bulk dispatcher uses the shared VAYUTHON template and still checks each recipient', async t => {
  const bulk = crypto.randomUUID();
  const generic = crypto.randomUUID();
  const noLink = crypto.randomUUID();
  const invalidLink = crypto.randomUUID();
  const approvedBody = 'Fixture <copy> & more\nNew line.\n\nThe VAYUTHON Team';
  const guide = 'https://vayuthon.genmitra.com/how-to-register?a=1&b=2';
  const matches = [
    { broadcast_id: bulk, email: 'eligible@example.test' },
    { broadcast_id: bulk, email: 'already-joined@example.test' },
    { broadcast_id: generic, email: 'attendee@example.test', link: 'https://vayuthon.genmitra.com/schedule' },
    { broadcast_id: noLink, email: 'no-link@example.test', link: null },
    { broadcast_id: invalidLink, email: 'invalid-link@example.test', link: '/not-an-email-link' },
  ].map(job => ({ link: guide, ...job, title: 'Fixture <subject>', message: approvedBody, claimed_at: new Date().toISOString() }));
  const status = {};
  t.mock.method(globalThis, 'fetch', async (request, options) => {
    const url = new URL(request);
    if (url.pathname.endsWith('/claim_targeted_broadcast_emails')) return Response.json(matches);
    if (url.pathname.endsWith('/targeted_broadcasts')) return Response.json([
      { id: bulk, audience: { kind: 'pending_squad' } },
      ...[generic, noLink, invalidLink].map(id => ({ id, audience: { kind: 'confirmed' } })),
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
    sent.push(payload);
    return { success: true, id: 'simulated-id' };
  });
  await processBroadcastEmails(env);
  assert.deepEqual(sent.map(({ to, templateType }) => [to, templateType]), [
    ['eligible@example.test', 'pending_squad_follow_up'], ['attendee@example.test', 'targeted_broadcast'],
    ['no-link@example.test', 'targeted_broadcast'], ['invalid-link@example.test', 'targeted_broadcast'],
  ]);
  for (const email of sent) {
    assert.match(email.html, /<!DOCTYPE html>/);
    assert.match(email.html, /vayuthon-logo\.png/);
    assert.match(email.html, /Organized by GenMitra Innovations LLP/);
    assert.match(email.html, /Fixture &lt;subject&gt;/);
    assert.match(email.html, /<p>Fixture &lt;copy&gt; &amp; more<br>New line\.<\/p><p>The VAYUTHON Team<\/p>/);
    assert.doesNotMatch(email.html, /<copy>/);
    assert.equal(email.subject, 'Fixture <subject>');
  }
  assert.match(sent[0].html, /Registration follow-up/);
  assert.match(sent[0].html, /Continue registration/);
  assert.match(sent[0].html, /how-to-register\?a=1&amp;b=2/);
  assert.equal(sent[0].text, approvedBody + '\n\n' + guide);
  assert.match(sent[1].html, /Event update/);
  assert.match(sent[1].html, /class="btn-primary"[^>]+>Open link/);
  assert.equal(sent[1].text, approvedBody + '\n\nhttps://vayuthon.genmitra.com/schedule');
  for (const email of sent.slice(2)) {
    assert.doesNotMatch(email.html, /class="btn-primary"/);
    assert.doesNotMatch(email.html, /not-an-email-link/);
    assert.equal(email.text, approvedBody);
  }
  assert.deepEqual(status, {
    'eligible@example.test': 'simulated', 'already-joined@example.test': 'skipped', 'attendee@example.test': 'simulated',
    'no-link@example.test': 'simulated', 'invalid-link@example.test': 'simulated',
  });
});
