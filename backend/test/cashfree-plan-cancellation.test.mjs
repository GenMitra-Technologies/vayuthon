import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { squadRouter } from '../src/routes/squad.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { PaymentService } from '../src/services/payment-service.ts';
import { CashfreeProvider } from '../src/services/providers/cashfree.ts';
import { REGISTRATION_PLANS } from '../../shared/registration-plans.ts';

test('Cashfree cancellation validates ownership, needs explicit confirmation and never reprices before termination', async t => {
  const captain = { id: 'cash-plan-captain', email: 'cash-plan@example.test', role: 'captain' };
  const team = { id: 'cashfree-cancellation-squad', edition_slug: '2026', status: 'pending_payment', captain_user_id: captain.id,
    captain_email: captain.email, registration_plan: 'team_pass', registration_plan_id: 'team_pass', original_price: 499,
    checkout_started_at: '2026-12-08T10:00:00Z', coupon_discount: 0, amount_paid: 0 };
  const payment = { team_id: team.id, order_id: 'CF_existing_123', provider: 'cashfree', status: 'created',
    currency: 'INR', amount: 499, amount_subunits: 49900 };
  const config = { ...mockStorage.config, registration_plans: Object.values(REGISTRATION_PLANS) };
  const reset = () => {
    team.registration_plan = team.registration_plan_id = 'team_pass';
    team.original_price = 499;
    payment.status = 'created';
    payment.provider = 'cashfree';
    delete payment.plan_change_retired_at;
  };
  let gatewayStatus;
  let terminationStatus;
  let gatewayReads = 0, terminationCalls = 0;
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async token => token === 'captain'
    ? captain : { id: 'other', email: 'other@example.test', role: 'participant' });
  t.mock.method(DatabaseService.prototype, 'getTeamForUser', async () => ({ ...team, payments: [payment] }));
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => config);
  t.mock.method(DatabaseService.prototype, 'getSquadReferralStats', async () => null);
  t.mock.method(PaymentService.prototype, 'getCashfreeOrder', async orderId => {
    assert.equal(orderId, payment.order_id);
    gatewayReads++;
    return { orderId, amount: 499, currency: 'INR', status: gatewayStatus };
  });
  t.mock.method(PaymentService.prototype, 'terminateCashfreeOrder', async orderId => {
    assert.equal(orderId, payment.order_id);
    terminationCalls++;
    return terminationStatus;
  });
  mockStorage.teams.push(team);
  mockStorage.payments.push(payment);
  const originalPlans = mockStorage.config.registration_plans;
  mockStorage.config.registration_plans = config.registration_plans;
  try {
    const app = new Hono().route('/squad', squadRouter);
    const target = { currentPlan: 'team_pass', plan: 'team_pass_meals', expectedPrice: 1199 };
    const call = (input, token = 'captain') => app.request(input ? '/squad/payment/plan' : '/squad/payment', {
      method: input ? 'PATCH' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: input ? JSON.stringify(input) : undefined,
    }, { ENVIRONMENT: 'test', EDITION_SLUG: '2026' });
    assert.equal((await (await call()).json()).team.planChangeCancelsCheckout, true);
    assert.equal((await call({ ...target, cancelCheckout: true }, 'other')).status, 403);
    assert.equal((await call(target)).status, 409);
    assert.equal(gatewayReads, 0);

    gatewayStatus = 'ACTIVE';
    terminationStatus = 'TERMINATION_REQUESTED';
    const pending = await call({ ...target, cancelCheckout: true });
    assert.equal(pending.status, 202);
    assert.equal((await pending.json()).cancellationPending, true);
    assert.equal(terminationCalls, 1);
    assert.equal(team.original_price, 499);
    assert.equal(payment.plan_change_retired_at, undefined);
    gatewayStatus = 'TERMINATION_REQUESTED';
    assert.equal((await call({ ...target, cancelCheckout: true })).status, 202);
    assert.equal(terminationCalls, 1, 'polling does not resend a cancellation already in progress');

    gatewayStatus = 'TERMINATED';
    assert.equal((await call({ ...target, cancelCheckout: true })).status, 200);
    assert.equal(terminationCalls, 1);
    assert.equal(team.original_price, 1199);
    assert.equal(team.status, 'pending_payment');
    assert.equal(payment.status, 'failed');
    assert.ok(payment.plan_change_retired_at);
    assert.equal((await (await call()).json()).team.payment, null);

    reset();
    gatewayStatus = 'PAID';
    assert.equal((await call({ ...target, cancelCheckout: true })).status, 409);
    assert.equal(team.original_price, 499);
    assert.equal(terminationCalls, 1);
    assert.equal(payment.plan_change_retired_at, undefined);
    payment.provider = 'razorpay';
    assert.equal((await (await call()).json()).team.planChangeCancelsCheckout, false);
    const reads = gatewayReads;
    assert.equal((await call({ ...target, cancelCheckout: true })).status, 409);
    assert.equal(gatewayReads, reads, 'Razorpay is untouched');
  } finally {
    mockStorage.config.registration_plans = originalPlans;
    for (const [rows, field] of [[mockStorage.teams, 'id'], [mockStorage.payments, 'team_id'], [mockStorage.teamChangeAudit, 'team_id']]) {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i][field] === team.id) rows.splice(i, 1);
    }
  }
});

test('Cashfree uses the termination API and rejects results for any other order', async t => {
  const requests = [];
  let returnedOrder = 'CF_existing_123';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options]);
    return Response.json({ order_id: returnedOrder, order_status: 'TERMINATION_REQUESTED' });
  });
  const gateway = new CashfreeProvider({ ENVIRONMENT: 'staging', CASHFREE_APP_ID: 'fixture-app', CASHFREE_SECRET_KEY: 'fixture-secret' });
  assert.equal(await gateway.terminateOrder('CF_existing_123'), 'TERMINATION_REQUESTED');
  assert.equal(requests[0][0], 'https://sandbox.cashfree.com/pg/orders/CF_existing_123');
  assert.equal(requests[0][1].method, 'PATCH');
  assert.equal(requests[0][1].headers['x-api-version'], '2026-01-01');
  assert.deepEqual(JSON.parse(requests[0][1].body), { order_status: 'TERMINATED' });
  returnedOrder = 'CF_wrong_123456';
  await assert.rejects(gateway.terminateOrder('CF_existing_123'), /unexpected order/);
  await assert.rejects(gateway.terminateOrder('cf_sim_499_12345'), /unavailable/);
  assert.equal(requests.length, 2);
});
