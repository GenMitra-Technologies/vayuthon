import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseService } from '../src/services/supabase.ts';

function liveDb(rpc) {
  const db = new DatabaseService({ USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true' });
  db.isLive = true;
  db.client = {
    rpc,
    from() {
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
    },
  };
  return db;
}

function squadInput(extra = {}) {
  return {
    editionSlug: '2026', teamName: 'RPC Contract Squad', problemStatement: 'Local test', solutionMedium: 'software',
    captainName: 'Test Captain', captainEmail: 'captain@example.test', captainPhone: '9876543210',
    captainConsent: true, participants: [], fee: 1199, orderId: 'rpc_test', provider: 'cashfree',
    plan: 'team_pass_meals', originalPrice: 1199, couponDiscount: 0, ...extra,
  };
}

test('spot registration uses the plan-aware pricing RPC and sends the selected plan', async () => {
  const db = liveDb(async (name, args) => {
      assert.equal(name, 'create_priced_spot_team');
      assert.equal(Object.keys(args).length, 15);
      assert.equal(args.p_fee, 499);
      assert.equal(args.p_provider, 'cash_on_site');
      assert.equal(args.p_registration_plan, 'team_pass');
      assert.equal(args.p_team_pass_price, 499);
      assert.equal(args.p_meals_price, 1199);
      return { data: { status: 'pending_payment' }, error: null };
  });
  const result = await db.createTeamAtomic({
    editionSlug: '2026', teamName: 'Spot Squad', problemStatement: 'Local test', solutionMedium: 'software',
    captainName: 'Test Captain', captainEmail: 'captain@example.test', captainPhone: '9876543210',
    captainConsent: true, participants: [], fee: 499, orderId: 'spot_test', provider: 'cash_on_site',
    isSpotRegistration: true, plan: 'team_pass',
    spotPrices: { teamPass: 499, meals: 1199, surcharge: 0 },
  });
  assert.equal(result.status, 'pending_payment');
});

test('regular and hardware registrations send the coupon-aware plan RPC arguments', async (t) => {
  for (const path of [
    { label: 'regular', expectedName: 'create_team_with_participants', extra: {} },
    { label: 'hardware', expectedName: 'create_team_with_hardware', extra: { hardwareDetails: 'Sensor prototype' } },
  ]) {
    await t.test(path.label, async () => {
      const db = liveDb(async (name, args) => {
        assert.equal(name, path.expectedName);
        assert.equal(args.p_registration_plan_id, 'team_pass_meals');
        assert.equal(args.p_original_fee, 1199);
        assert.equal(args.p_discount_amount, 0);
        assert.equal(args.p_coupon_reservation_id, null);
        assert.equal(args.p_hardware_details, path.extra.hardwareDetails);
        assert.equal(Object.keys(args).length, path.label === 'hardware' ? 17 : 16);
        return { data: { status: 'pending_payment' }, error: null };
      });
      await db.createTeamAtomic(squadInput(path.extra));
    });
  }
});

test('admin registration sends the selected plan and pricing to its matching RPC', async () => {
  const db = liveDb(async (name, args) => {
    assert.equal(name, 'create_admin_team_with_participants');
    assert.equal(Object.keys(args).length, 16);
    assert.equal(args.p_registration_plan_id, 'team_pass_meals');
    assert.equal(args.p_original_fee, 1199);
    assert.equal(args.p_discount_amount, 0);
    assert.equal(args.p_coupon_reservation_id, null);
    return { data: { status: 'pending_payment' }, error: null };
  });
  await db.createTeamAtomic(squadInput({ isAdminRegistration: true }));
});

test('spot registration fails clearly when selected plan pricing is missing', async () => {
  const db = liveDb(async () => {
    assert.fail('Legacy spot RPC must not be called without plan pricing.');
  });
  await assert.rejects(
    db.createTeamAtomic(squadInput({ isSpotRegistration: true, plan: undefined, originalPrice: undefined })),
    /selected plan and current pricing/,
  );
});
