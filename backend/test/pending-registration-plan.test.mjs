import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import { squadRouter } from '../src/routes/squad.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { REGISTRATION_PLANS } from '../../shared/registration-plans.ts';

test('only a captain can change an unpaid plan before checkout, at the active price', async () => {
  const originals = Object.fromEntries(['getUserByToken', 'getTeamForUser', 'getEventConfig', 'getSquadReferralStats']
    .map(key => [key, DatabaseService.prototype[key]]));
  const captain = { id: 'plan-captain', email: 'plan-captain@example.test', role: 'captain' };
  const team = { id: 'plan-test-team', edition_slug: '2026', status: 'pending_payment', captain_user_id: captain.id,
    captain_email: captain.email, registration_plan: 'team_pass', registration_plan_id: 'team_pass',
    original_price: 798, coupon_discount: 0, amount_paid: 0, spot_registration_surcharge: 299,
    spot_team_pass_price: 798, spot_team_pass_meals_price: 1349 };
  const config = { ...mockStorage.config, registration_plans: Object.values(REGISTRATION_PLANS) };
  const syncTeam = () => ({ ...team, payments: mockStorage.payments.filter(payment => payment.team_id === team.id) });
  DatabaseService.prototype.getUserByToken = async token => token === 'captain' ? captain
    : token === 'member' ? { id: 'other-account', email: captain.email, role: 'participant' } : null;
  DatabaseService.prototype.getTeamForUser = async () => syncTeam();
  DatabaseService.prototype.getEventConfig = async () => config;
  DatabaseService.prototype.getSquadReferralStats = async () => null;
  const oldPlans = mockStorage.config.registration_plans;
  mockStorage.config.registration_plans = config.registration_plans;
  mockStorage.teams.push(team);
  try {
    const app = new Hono().route('/squad', squadRouter);
    const call = (token = 'captain', body, path = '/squad/payment') => app.request(path, {
      method: body ? 'PATCH' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }, { ENVIRONMENT: 'test', EDITION_SLUG: '2026' });
    const target = { plan: 'team_pass_meals', currentPlan: 'team_pass', expectedPrice: 1349 };
    const patch = (token, input = target) => call(token, input, '/squad/payment/plan');
    assert.deepEqual((await (await call()).json()).team.planChangeOptions,
      [{ id: 'team_pass_meals', name: 'Team Pass + Meals', price: 1349 }]);
    assert.deepEqual((await (await call('member')).json()).team.planChangeOptions, []);
    assert.equal((await patch('bad')).status, 401);
    assert.equal((await patch('member')).status, 403);
    assert.equal((await patch('captain', { ...target, expectedPrice: 1199 })).status, 409);
    config.registration_plans = [REGISTRATION_PLANS.team_pass, { ...REGISTRATION_PLANS.team_pass_meals, active: false }];
    assert.equal((await patch('captain')).status, 409);
    config.registration_plans = Object.values(REGISTRATION_PLANS);
    assert.equal((await patch('captain')).status, 200);
    assert.equal(team.registration_plan, 'team_pass_meals');
    assert.equal(team.registration_plan_id, 'team_pass_meals');
    assert.equal(team.original_price, 1349);
    assert.equal(team.spot_registration_surcharge, 150);
    assert.equal(team.status, 'pending_payment');
    assert.equal(mockStorage.payments.some(payment => payment.team_id === team.id), false);
    assert.equal((await patch('captain')).status, 409);
    const db = new DatabaseService({ ENVIRONMENT: 'test' });
    const order = { teamId: team.id, editionSlug: '2026', provider: 'razorpay', orderId: 'fixture-plan-order',
      amount: 798, amountSubunits: 79800, currency: 'INR', receipt: 'fixture-plan', firstAttempt: { expectedPlan: 'team_pass' } };
    await assert.rejects(db.createPaymentAttempt(order), /checkout changed/);
    await db.createPaymentAttempt({ ...order, amount: 1349, amountSubunits: 134900, firstAttempt: { expectedPlan: 'team_pass_meals' } });
    const reverse = { plan: 'team_pass', currentPlan: 'team_pass_meals', expectedPrice: 798 };
    assert.equal((await patch('captain', reverse)).status, 409);
    mockStorage.payments.find(payment => payment.team_id === team.id).status = 'success';
    team.status = 'confirmed';
    assert.deepEqual((await (await call()).json()).team.planChangeOptions, []);
    assert.equal((await patch('captain', reverse)).status, 409);
  } finally {
    mockStorage.config.registration_plans = oldPlans;
    for (const [rows, field] of [[mockStorage.teams, 'id'], [mockStorage.payments, 'team_id'], [mockStorage.teamChangeAudit, 'team_id']]) {
      for (let index = rows.length - 1; index >= 0; index--) if (rows[index][field] === team.id) rows.splice(index, 1);
    }
    Object.assign(DatabaseService.prototype, originals);
  }
});
