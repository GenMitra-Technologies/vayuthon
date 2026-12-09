import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { describeCrmPayment } from '../src/services/crm-payment-guidance.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { helpdeskRouter } from '../src/routes/helpdesk.ts';

const config = {};
const team = { status: 'pending_payment', captain_user_id: 'captain', original_price: 1199, amount_paid: 0,
  registration_plan: 'team_pass_meals', payments: [] };
const cashfree = { provider: 'cashfree', status: 'created', order_id: 'fake-order-test' };
const describe = overrides => describeCrmPayment({ ...team, ...overrides }, config);

test('CRM guidance follows the captain rules for unstarted, active Cashfree, and Razorpay checkouts', () => {
  assert.deepEqual(describe({}), { paymentState: 'not_started', planAction: 'change' });
  assert.deepEqual(describe({ payments: [cashfree] }), { paymentState: 'checkout_started', planAction: 'cancel_cashfree' });
  assert.deepEqual(describe({ payments: [{ ...cashfree, provider: 'razorpay' }] }), { paymentState: 'checkout_started', planAction: 'locked', planBlocker: 'checkout' });
  assert.deepEqual(describe({ payments: [{ ...cashfree, plan_change_retired_at: '2026-12-09' }] }), { paymentState: 'not_started', planAction: 'change' });
  assert.equal(describe({ coupon_discount: 200 }).planBlocker, 'coupon');
  assert.equal(describeCrmPayment(team, { registration_plans: [] }).planBlocker, 'no_alternative');
  assert.equal(describe({ captain_user_id: null }).planBlocker, 'captain_missing');
});

test('CRM distinguishes a verified registration from ambiguous payment or a reported-charge follow-up', () => {
  assert.deepEqual(describe({ payments: [{ ...cashfree, status: 'processing' }] }), { paymentState: 'verify_first', planAction: 'cancel_cashfree' });
  assert.deepEqual(describe({ checkout_started_at: '2026-12-09' }), { paymentState: 'verify_first', planAction: 'locked', planBlocker: 'verify' });
  assert.deepEqual(describe({ amount_paid: 499 }), { paymentState: 'verify_first', planAction: 'locked', planBlocker: 'verify' });
  assert.deepEqual(describe({ payments: null }), { paymentState: 'verify_first', planAction: 'locked', planBlocker: 'verify' });
  assert.deepEqual(describe({ status: 'confirmed' }), { paymentState: 'confirmed', planAction: 'locked' });
  assert.deepEqual(describe({ payments: [{ ...cashfree, status: 'success' }] }), { paymentState: 'paid_recorded', planAction: 'locked' });
  assert.deepEqual(describe({ payments: [{ ...cashfree, status: 'success', upgrade_for_plan: 'team_pass_meals' }] }), { paymentState: 'not_started', planAction: 'locked', planBlocker: 'checkout' });
  assert.deepEqual(describe({ status: 'waitlisted' }), { paymentState: 'waitlisted', planAction: 'locked' });
  assert.deepEqual(describe({ status: 'draft' }), { paymentState: 'incomplete', planAction: 'locked' });
});

test('payment guidance requires staff, is edition scoped, and returns no order identifier or contact details', async () => {
  const mock = DatabaseService.prototype;
  const original = Object.fromEntries(['getUserByToken', 'getRoleGrants', 'getCrmPaymentSnapshot', 'getEventConfig'].map(key => [key, mock[key]]));
  const id = crypto.randomUUID();
  let requests = [];
  mock.getUserByToken = async role => ({ id, role, email: 'fake@example.test', fullName: 'Fixture' });
  mock.getRoleGrants = async () => [];
  mock.getCrmPaymentSnapshot = async (squadId, edition) => {
    requests.push([squadId, edition]);
    return edition === '2026' ? { ...team, captain_email: 'fixture-captain@example.test', payments: [cashfree] } : null;
  };
  mock.getEventConfig = async () => config;
  try {
    const app = new Hono().route('/api/helpdesk', helpdeskRouter);
    const request = (role, edition = '2026', target = id) => app.request(`/api/helpdesk/leads/${target}/payment-guidance`,
      { headers: role ? { Authorization: `Bearer ${role}` } : {} }, { ENVIRONMENT: 'test', EDITION_SLUG: edition });
    assert.equal((await request()).status, 401);
    assert.equal((await request('participant')).status, 403);
    assert.equal((await request('helpdesk', '2026', 'bad')).status, 400);
    assert.equal(requests.length, 0);
    assert.equal((await request('helpdesk', '2025')).status, 404);
    const response = await request('helpdesk');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(await response.json(), { success: true, guidance: { paymentState: 'checkout_started', planAction: 'cancel_cashfree' } });
    assert.deepEqual(requests, [[id, '2025'], [id, '2026']]);
  } finally { Object.assign(mock, original); }
});
