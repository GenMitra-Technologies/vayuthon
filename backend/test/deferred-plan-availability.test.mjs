import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import { PaymentService } from '../src/services/payment-service.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { REGISTRATION_PLANS } from '../../shared/registration-plans.ts';

test('a newly deferred public squad cannot start checkout for a sold-out plan', async t => {
  const user = { id: 'saved-squad-captain', email: 'captain@example.test', role: 'captain' };
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => user);
  t.mock.method(DatabaseService.prototype, 'getTeamForUser', async () => ({
    id: 'saved-squad', edition_slug: '2026', team_name: 'Saved Squad', status: 'pending_payment',
    registration_plan: 'team_pass_meals', public_checkout_deferred: true, original_price: 1199,
    coupon_discount: 0, amount_paid: 0, payments: [],
  }));
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({
    public_checkout_enabled: true, enabled_payment_gateways: ['cashfree'],
    registration_plans: [REGISTRATION_PLANS.team_pass, { ...REGISTRATION_PLANS.team_pass_meals, active: false }],
  }));
  t.mock.method(DatabaseService.prototype, 'getRegistrationCapacity', async () => ({ full: false }));
  const order = t.mock.method(PaymentService.prototype, 'createOrder', async () => {
    throw Error('The gateway should not be contacted');
  });
  const app = new Hono().route('/squad', squadRouter);
  const response = await app.request('/squad/payment/retry', {
    method: 'POST', headers: { Authorization: 'Bearer captain', 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'cashfree' }),
  }, { ENVIRONMENT: 'test', EDITION_SLUG: '2026' });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /plan is no longer available/);
  assert.equal(order.mock.callCount(), 0);
});
