import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('admin meal-plan upgrade records only the unpaid balance and grants meals after payment confirmation', async () => {
  const db = new DatabaseService({ USE_MOCK_STORAGE: 'true', ENVIRONMENT: 'test' });
  const teamId = crypto.randomUUID();
  const participantId = crypto.randomUUID();
  const team = { id: teamId, public_id: 'VAYU26-SQ-987654', edition_slug: '2026', team_name: 'Upgrade Test Team', registration_plan: 'team_pass', original_price: 499, coupon_discount: 0, amount_paid: 499, status: 'confirmed' };
  const participant = { id: participantId, team_id: teamId, email: `upgrade-${teamId}@example.test`, check_in_token: `token-${teamId}` };
  const originalPayment = { id: crypto.randomUUID(), team_id: teamId, edition_slug: '2026', order_id: `paid-${teamId}`, provider: 'razorpay', amount: 499, amount_subunits: 49900, status: 'created', registration_plan: 'team_pass', original_amount: 499, discount_amount: 0 };
  const previousStatus = mockStorage.config.status;
  mockStorage.config.status = 'DEVELOPMENT';
  mockStorage.teams.push(team);
  mockStorage.participants.push(participant);
  mockStorage.payments.push(originalPayment);
  try {
    await db.markPaymentSuccess({ orderId: originalPayment.order_id });
    assert.equal(originalPayment.invoice_number, 'GMI-VAYU-26-00000001');
    const duplicate = await db.markPaymentSuccess({ orderId: originalPayment.order_id });
    assert.equal(duplicate.duplicate, true);
    assert.equal(originalPayment.invoice_number, 'GMI-VAYU-26-00000001');
    assert.equal(await db.findPaymentCollection('Upgrade Test Team'), null);
    assert.equal((await db.findPaymentCollection('vayu26-sq-987654')).id, teamId);
    const cancelled = await db.upgradeRegistrationPlan(teamId, 'admin-test');
    await assert.rejects(db.cancelRegistrationPlanUpgrade(teamId, originalPayment.order_id, 'admin-test'), /Upgrade request not found/);
    await db.cancelRegistrationPlanUpgrade(teamId, cancelled.paymentOrderId, 'admin-test');
    await db.cancelRegistrationPlanUpgrade(teamId, cancelled.paymentOrderId, 'admin-test');
    assert.equal(mockStorage.teamChangeAudit.filter((entry) => entry.team_id === teamId && entry.action === 'registration_plan_upgrade_cancelled').length, 1);
    await assert.rejects(db.confirmCashPayment(cancelled.paymentOrderId, 'onboarder-test'), /can no longer be confirmed/);
    assert.equal((await db.findPaymentCollection(team.public_id)).payments[0].order_id, originalPayment.order_id);
    assert.equal(team.amount_paid, 499);

    const result = await db.upgradeRegistrationPlan(teamId, 'admin-test');
    assert.notEqual(result.paymentOrderId, cancelled.paymentOrderId);
    await db.cancelRegistrationPlanUpgrade(teamId, cancelled.paymentOrderId, 'admin-test');
    assert.equal(result.balanceDue, 700);
    assert.equal(result.originalPrice, 1199);
    assert.equal(team.registration_plan, 'team_pass');
    const upgradePayment = mockStorage.payments.find((payment) => payment.order_id === result.paymentOrderId);
    assert.equal(upgradePayment.amount, 700);
    assert.equal(upgradePayment.amount_subunits, 70000);
    assert.equal(upgradePayment.status, 'created');
    assert.equal(upgradePayment.invoice_number, undefined);
    await assert.rejects(db.redeemItem('2026', participant.check_in_token, 'meal_day1_lunch'), /does not include meals/);

    const confirmation = await db.confirmCashPayment(result.paymentOrderId, 'onboarder-test', 'upi', 'UPGRADEUTR123');
    assert.equal(confirmation.success, true);
    await assert.rejects(db.cancelRegistrationPlanUpgrade(teamId, result.paymentOrderId, 'admin-test'), /Only a pending upgrade/);
    assert.equal(upgradePayment.invoice_number, 'GMI-VAYU-26-00000002');
    assert.equal(team.registration_plan, 'team_pass_meals');
    assert.equal(team.original_price, 1199);
    assert.equal(team.amount_paid, 1199);
    assert.equal(upgradePayment.collection_method, 'upi');
    assert.equal(upgradePayment.collection_reference, 'UPGRADEUTR123');
    assert.equal((await db.redeemItem('2026', participant.check_in_token, 'meal_day1_lunch')).success, true);
    assert.equal((await db.redeemItem('2026', participant.check_in_token, 'meal_day1_dinner')).success, true);
    await db.markPaymentRefunded(upgradePayment.order_id);
    assert.equal(upgradePayment.status, 'refunded');
    assert.equal(upgradePayment.invoice_number, 'GMI-VAYU-26-00000002');
  } finally {
    mockStorage.config.status = previousStatus;
    mockStorage.teams = mockStorage.teams.filter((item) => item.id !== teamId);
    mockStorage.participants = mockStorage.participants.filter((item) => item.id !== participantId);
    mockStorage.payments = mockStorage.payments.filter((item) => item.team_id !== teamId);
    mockStorage.teamChangeAudit = mockStorage.teamChangeAudit.filter((item) => item.team_id !== teamId);
    mockStorage.participantRedemptions = mockStorage.participantRedemptions.filter((item) => item.participant_id !== participantId);
  }
});
