import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { squadRouter } from '../src/routes/squad.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { PaymentService } from '../src/services/payment-service.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import { consentTestSalt, requiredConsents } from './fixtures/dpdp.mjs';

const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', ENVIRONMENT: 'test',
  CONSENT_HASH_SALT: consentTestSalt, EDITION_SLUG: '2026' };

function mockNotifications(t) {
  t.mock.method(ReminderService.prototype, 'dispatchAmbassadorMilestones', async () => {});
  return t.mock.method(ReminderService.prototype, 'sendPaymentConfirmationEmail', async () => {});
}

const app = new Hono();
app.route('/api/squad', squadRouter);
async function fixture(key, provider) {
  const db = new DatabaseService(env);
  const email = `${key}@example.test`;
  const captain = await db.signUpUser({ email, password: 'fixture-password-123', fullName: 'Fixture Captain',
    consents: requiredConsents, role: 'captain' });
  const team = { id: `team-${key}`, edition_slug: '2026', team_name: 'Fixture Squad',
    captain_user_id: captain.user.id, captain_email: email, status: 'pending_payment' };
  mockStorage.teams.push(team);
  const payment = { order_id: `order-${key}`, team_id: team.id, provider, amount: 499,
    amount_subunits: 49900, currency: 'INR', status: 'created', created_at: new Date().toISOString() };
  mockStorage.payments.push(payment);
  return { team, payment, check: () => app.request('/api/squad/payment/reconcile', {
    method: 'POST', headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, env) };
}

test('checking an expired online order never creates a checkout order', async t => {
  const email = mockNotifications(t);
  const { team, payment, check } = await fixture('expired-online', 'cashfree');
  const create = t.mock.method(PaymentService.prototype, 'createOrder', async () => { throw new Error('Unexpected fixture order creation'); });
  const lookup = t.mock.method(PaymentService.prototype, 'getCashfreeOrder', async orderId => ({
    orderId, status: 'EXPIRED', amount: 499, currency: 'INR',
  }));
  const response = await check();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, status: 'pending_payment' });
  assert.equal(lookup.mock.calls.length, 1);
  assert.equal(create.mock.calls.length, 0);
  assert.equal(email.mock.calls.length, 0);
  assert.equal(team.status, 'pending_payment');
  assert.equal(payment.status, 'created');
  assert.equal(mockStorage.payments.filter(row => row.team_id === team.id).length, 1);
});

test('a paid Cashfree order confirms the existing attempt idempotently', async t => {
  const email = mockNotifications(t);
  const { team, payment, check } = await fixture('paid-cashfree', 'cashfree');
  const create = t.mock.method(PaymentService.prototype, 'createOrder', async () => { throw new Error('Unexpected fixture order creation'); });
  const lookup = t.mock.method(PaymentService.prototype, 'getCashfreeOrder', async orderId => ({
    orderId, status: 'PAID', amount: 499, currency: 'INR',
  }));
  for (let i = 0; i < 2; i++) {
    const response = await check();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, status: 'confirmed' });
  }
  assert.equal(payment.status, 'success');
  assert.equal(team.status, 'confirmed');
  assert.equal(lookup.mock.calls.length, 1);
  assert.equal(create.mock.calls.length, 0);
  assert.equal(email.mock.calls.length, 1);
});

test('a paid Razorpay order requires complete matching capture details', async t => {
  const email = mockNotifications(t);
  const { team, payment, check } = await fixture('paid-razorpay', 'razorpay');
  let reportedCurrency;
  const create = t.mock.method(PaymentService.prototype, 'createOrder', async () => { throw new Error('Unexpected fixture order creation'); });
  t.mock.method(PaymentService.prototype, 'getRazorpayOrder', async orderId => ({
    orderId, status: 'paid', amountSubunits: 49900, amountPaidSubunits: 49900, currency: 'INR', reportedCurrency,
  }));
  const incomplete = await check();
  assert.equal(incomplete.status, 409);
  assert.equal(payment.status, 'created');
  assert.equal(email.mock.calls.length, 0);

  reportedCurrency = 'INR';
  const complete = await check();
  assert.equal(complete.status, 200);
  assert.deepEqual(await complete.json(), { success: true, status: 'confirmed' });
  assert.equal(team.status, 'confirmed');
  assert.equal(payment.status, 'success');
  assert.equal(create.mock.calls.length, 0);
  assert.equal(email.mock.calls.length, 1);
});
