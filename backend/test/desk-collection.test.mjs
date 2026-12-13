import assert from 'node:assert/strict';
import test from 'node:test';
import { closeCashfreeOrdersForDesk, deskCollectionQuote } from '../src/services/desk-collection.ts';

const id = 'cf_desk_test_1';
const row = { order_id: id, provider: 'cashfree', amount_subunits: 49900, currency: 'INR', status: 'created' };
const team = { status: 'pending_payment', registration_plan: 'team_pass', original_price: 499, payments: [row] };
const config = { registration_plans: [{ id: 'team_pass', name: 'Team Pass', price: 499, mealsIncluded: false, active: true }], currency: 'INR' };

test('quote is limited to eligible unpaid squads and verified Cashfree candidates', () => {
  assert.deepEqual(deskCollectionQuote(team, config)?.orders, [row]);
  assert.equal(deskCollectionQuote({ ...team, payments: [] }, config)?.amountSubunits, 49900);
  for (const changed of [
    { payments: [{ ...row, provider: 'razorpay' }] }, { status: 'confirmed' }, { coupon_discount: 10 },
    { deferred_coupon_reservation_id: 'coupon' }, { amount_paid: 1 }, { payments: [{ ...row, status: 'success' }] },
    { payments: [], checkout_started_at: 'present' },
  ]) assert.equal(deskCollectionQuote({ ...team, ...changed }, config), null);
  assert.equal(deskCollectionQuote(team, { ...config, registration_close_at: '2000-01-01T00:00:00Z' }), null);
});

function gateway({ initial = 'ACTIVE', termination = 'TERMINATED', final = 'TERMINATED', pendingBefore = false, pendingAfter = false, amount = 499 } = {}) {
  let reads = 0;
  const cancelled = [];
  return {
    cancelled,
    getOrder: async id => ({ orderId: id, status: ++reads === 1 ? initial : final, amount, currency: 'INR' }),
    hasOnlyClosedAttempts: async () => reads === 1 ? !pendingBefore : !pendingAfter,
    terminateOrder: async id => { cancelled.push(id); return termination; },
  };
}

test('Cashfree must confirm closure and have no live attempts before desk preparation', async () => {
  const client = gateway();
  assert.deepEqual(await closeCashfreeOrdersForDesk([row], client), [id]);
  assert.deepEqual(client.cancelled, [id]);
  const closed = gateway({ initial: 'EXPIRED', final: 'EXPIRED' });
  assert.deepEqual(await closeCashfreeOrdersForDesk([row], closed), [id]);
  assert.deepEqual(closed.cancelled, []);
  for (const [options, message, cancels] of [
    [{ initial: 'PAID' }, /completed payment/, 0],
    [{ pendingBefore: true }, /not confirmed/, 0],
    [{ amount: 1 }, /Could not verify/, 0],
    [{ termination: 'TERMINATION_REQUESTED' }, /not confirmed/, 1],
    [{ termination: 'PAID' }, /completed payment/, 1],
    [{ final: 'PAID' }, /completed payment/, 1],
    [{ pendingAfter: true }, /not confirmed/, 1],
  ]) {
    const blocked = gateway(options);
    await assert.rejects(closeCashfreeOrdersForDesk([row], blocked), message);
    assert.equal(blocked.cancelled.length, cancels);
  }
});
