import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import { PaymentService } from '../src/services/payment-service.ts';
import { CashfreeProvider } from '../src/services/providers/cashfree.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { registrationCutoffReached } from '../src/utils/registration-cutoff.ts';

const cutoff = '2026-12-15T23:59:00+05:30';
const expiry = Date.parse(cutoff);

test('checkout cutoff includes the exact instant and is independent of time zone', () => {
  assert.equal(registrationCutoffReached(cutoff, expiry - 1), false);
  assert.equal(registrationCutoffReached(cutoff, expiry), true);
  assert.equal(registrationCutoffReached(cutoff, expiry + 1), true);
  assert.equal(registrationCutoffReached(null, expiry), false);
});

test('closed checkout never opens a new or existing gateway session', async t => {
  t.mock.method(Date, 'now', () => expiry);
  const user = { id: 'captain', email: 'captain@example.test', role: 'captain' };
  const team = { id: 'team', edition_slug: '2026', captain_user_id: user.id, status: 'pending_payment' };
  let payments = [];
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => user);
  t.mock.method(DatabaseService.prototype, 'getTeamForUser', async () => ({ ...team, payments }));
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({
    registration_close_at: cutoff, public_checkout_enabled: true, enabled_payment_gateways: ['cashfree'],
  }));
  const read = t.mock.method(PaymentService.prototype, 'getCashfreeOrder', async orderId => ({
    orderId, status: 'PAID', amount: 499, currency: 'INR',
  }));
  const create = t.mock.method(PaymentService.prototype, 'createOrder', async () => {
    throw new Error('Closed checkout tried to create an order.');
  });
  t.mock.method(DatabaseService.prototype, 'markPaymentSuccess', async () => ({ duplicate: true }));
  const app = new Hono().route('/squad', squadRouter);
  const makeRequest = (path, method = 'GET', body) => app.request('/squad/payment/' + path, {
    method, headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, { ENVIRONMENT: 'test' });
  assert.equal((await makeRequest('gateways')).status, 410);
  assert.equal((await makeRequest('retry', 'POST', { provider: 'cashfree' })).status, 410);
  payments = [{ order_id: 'CF_fixture', provider: 'cashfree', status: 'created', amount: 499,
    amount_subunits: 49900, currency: 'INR' }];
  assert.equal((await makeRequest('retry', 'POST')).status, 410);
  assert.equal(create.mock.calls.length, 0);
  assert.equal(read.mock.calls.length, 0);
  const response = await makeRequest('reconcile', 'POST');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'confirmed');
  assert.equal(read.mock.calls.length, 1);
});

test('automatic reminders do not query or contact eligible captains at the cutoff', async t => {
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({
    registration_close_at: cutoff, abandoned_reminders_enabled: true,
  }));
  const unpaid = t.mock.method(DatabaseService.prototype, 'getUnpaidRegistrations', async () => []);
  assert.deepEqual(await new ReminderService({ ENVIRONMENT: 'test' })
    .processAbandonedReminders('2026', new Date(expiry)), { processed: 0, sent: 0, skipped: 0 });
  assert.equal(unpaid.mock.calls.length, 0);
});

test('new Cashfree orders carry the cutoff and existing pending attempts are not considered safe to terminate', async t => {
  const service = new CashfreeProvider({ ENVIRONMENT: 'staging', CASHFREE_APP_ID: 'fixture', CASHFREE_SECRET_KEY: 'fixture' });
  let attempts = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (url.endsWith('/payments')) return Response.json(attempts);
    assert.equal(request.method, 'POST');
    assert.equal(JSON.parse(request.body).order_expiry_time, '2026-12-15T18:29:00.000Z');
    return Response.json({ order_id: 'CF_fixture', order_amount: 499, order_currency: 'INR' });
  });
  await service.createOrder({ teamId: 'fixture', teamName: 'Fixture', editionSlug: '2026',
    amount: 499, amountSubunits: 49900, currency: 'INR', orderExpiresAt: cutoff,
    customer: { name: 'Fixture', email: 'fixture@example.test', phone: '0000000000' } });
  assert.equal(await service.hasOnlyClosedAttempts('CF_fixture'), true);
  for (const payment_status of ['PENDING', 'SUCCESS', 'UNKNOWN']) {
    attempts = [{ order_id: 'CF_fixture', payment_status }];
    assert.equal(await service.hasOnlyClosedAttempts('CF_fixture'), false);
  }
  attempts = [{ order_id: 'CF_fixture', payment_status: 'FAILED' }];
  assert.equal(await service.hasOnlyClosedAttempts('CF_fixture'), true);
});

test('Cashfree cleanup starts at the cutoff, closes idle orders and preserves pending and paid orders', async t => {
  const { closeExpiredRegistrationCheckouts } = await import('../src/services/close-expired-registration-checkouts.ts');
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({ registration_close_at: cutoff }));
  const env = { ENVIRONMENT: 'production', SUPABASE_URL: 'https://payment-fixture.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'fixture', CASHFREE_APP_ID: 'fixture', CASHFREE_SECRET_KEY: 'fixture' };
  const ids = ['CF_fixture_idle', 'CF_fixture_pending', 'CF_fixture_paid'];
  const closed = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const req = new URL(url.toString());
    if (req.hostname === 'payment-fixture.supabase.co') {
      assert.equal(req.pathname, '/rest/v1/payments');
      assert.equal(req.searchParams.get('teams.status'), 'eq.pending_payment');
      assert.equal(req.searchParams.get('upgrade_for_plan'), 'is.null');
      return Response.json(ids.map(order_id => ({ order_id })), { headers: { 'content-range': '0-2/3' } });
    }
    const [, , , orderId, suffix] = req.pathname.split('/');
    assert.ok(ids.includes(orderId));
    if (suffix === 'payments') return Response.json(orderId.endsWith('pending')
      ? [{ order_id: orderId, payment_status: 'PENDING' }] : []);
    if (options.method === 'PATCH') {
      closed.push(orderId);
      return Response.json({ order_id: orderId, order_status: 'TERMINATED' });
    }
    return Response.json({ order_id: orderId, order_status: orderId.endsWith('paid') ? 'PAID' : 'ACTIVE' });
  });
  assert.equal(await closeExpiredRegistrationCheckouts(env, expiry - 1), undefined);
  assert.equal(fetchMock.mock.calls.length, 0);
  assert.deepEqual(await closeExpiredRegistrationCheckouts(env, expiry), { checked: 3, terminated: 1, pending: 1, errors: 0 });
  assert.deepEqual(closed, ['CF_fixture_idle']);
});

test('Helpdesk cannot issue or reopen an online link after the deadline, but an already paid order still verifies', async t => {
  const { helpdeskRouter } = await import('../src/routes/helpdesk.ts');
  t.mock.method(Date, 'now', () => expiry);
  const team = { id: 'team', edition_slug: '2026', team_name: 'Fixture', status: 'pending_payment' };
  const payment = { team_id: team.id, order_id: 'CF_fixture', provider: 'cashfree', status: 'created', amount: 499 };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({ id: 'staff', role: 'helpdesk' }));
  t.mock.method(DatabaseService.prototype, 'searchHelpdeskSquads', async () => [team]);
  t.mock.method(DatabaseService.prototype, 'getTeamById', async () => team);
  t.mock.method(DatabaseService.prototype, 'getPayment', async () => payment);
  t.mock.method(DatabaseService.prototype, 'getHelpdeskPaymentLink', async () => ({
    order_id: payment.order_id, team_id: team.id, expires_at: new Date(expiry + 60_000).toISOString(),
  }));
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({
    registration_close_at: cutoff, public_checkout_enabled: true, enabled_payment_gateways: ['cashfree'],
  }));
  t.mock.method(DatabaseService.prototype, 'markPaymentSuccess', async () => ({ duplicate: true }));
  const create = t.mock.method(PaymentService.prototype, 'createOrder', async () => { throw new Error('Closed checkout'); });
  let status = 'ACTIVE';
  t.mock.method(PaymentService.prototype, 'getCashfreeOrder', async () => ({
    status, orderId: payment.order_id, paymentSessionId: 'fixture', amount: 499, currency: 'INR',
  }));
  const app = new Hono().route('/helpdesk', helpdeskRouter);
  const request = (path, options = {}) => app.request('/helpdesk/' + path, options, { ENVIRONMENT: 'test' });
  const issued = await request('payment-links', { method: 'POST',
    headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json' }, body: JSON.stringify({ teamId: team.id }) });
  assert.equal(issued.status, 410);
  assert.equal(create.mock.calls.length, 0);
  const link = 'payment-links/' + 'f'.repeat(64);
  const closed = await request(link);
  assert.equal(closed.status, 410);
  assert.equal((await closed.json()).checkout, undefined);
  status = 'PAID';
  assert.equal((await (await request(link)).json()).status, 'paid');
});
