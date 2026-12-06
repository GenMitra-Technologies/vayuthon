import test from 'node:test';
import assert from 'node:assert/strict';
import { RedemptionsService } from '../src/services/database/redemptions.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('Plan ➔ Perks Architecture: Admin Configuration and Verification', async (t) => {
  const env = {
    USE_MOCK_STORAGE: 'true',
    ALLOW_MOCK_FOR_TESTS: 'true',
    ENVIRONMENT: 'test',
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: 'dev_secret_token_change_in_production_32chars_long_minimum',
  };
  const db = new DatabaseService(env);

  // Set event status to active on-site operations so redemptions are allowed
  if (!mockStorage.config) mockStorage.config = {};
  mockStorage.config.status = 'HACKATHON_IN_PROGRESS';

  // Seed two squads: one on 'team_pass' (₹499 flat squad) and one on 'team_pass_meals'
  const squadStandardId = 'squad-plan-standard-1';
  const squadMealsId = 'squad-plan-meals-1';

  mockStorage.teams = [
    {
      id: squadStandardId,
      name: 'Alpha Builders',
      team_name: 'Alpha Builders',
      status: 'confirmed',
      registration_plan: 'team_pass',
      edition_slug: '2026',
    },
    {
      id: squadMealsId,
      name: 'Beta Dynamos',
      team_name: 'Beta Dynamos',
      status: 'confirmed',
      registration_plan: 'team_pass_meals',
      edition_slug: '2026',
    },
  ];

  const builderStandard = {
    id: 'part-standard-1',
    name: 'Aarav Kumar',
    email: 'aarav@vayuthon.test',
    team_id: squadStandardId,
    check_in_token: 'TOKEN-STD-001',
    token: 'TOKEN-STD-001',
    checked_in: true,
  };

  const builderMeals = {
    id: 'part-meals-1',
    name: 'Diya Patel',
    email: 'diya@vayuthon.test',
    team_id: squadMealsId,
    check_in_token: 'TOKEN-MEALS-001',
    token: 'TOKEN-MEALS-001',
    checked_in: true,
  };

  mockStorage.participants = [builderStandard, builderMeals];
  mockStorage.participantRedemptions = [];

  await t.test('1. Configure Plan Perks via updateRedemptionItems', async () => {
    const configuredPerks = [
      {
        key: 'swag_bag_badge',
        label: '🎒 Welcome Swag Bag & Badge',
        category: 'swag',
        maxCount: 1,
        stationName: 'Ground Floor Registration',
        eligiblePlans: ['team_pass', 'team_pass_meals'], // All plans get swag
        isActive: true,
      },
      {
        key: 'day1_lunch_buffet',
        label: '🍽️ Day 1 Lunch Buffet',
        category: 'meal',
        maxCount: 1,
        stationName: 'Dining Hall Gate A',
        eligiblePlans: ['team_pass_meals'], // Only meal pass gets lunch by default
        isActive: true,
      },
      {
        key: 'midnight_coffee_snack',
        label: '☕ Midnight Coffee & Snack',
        category: 'snack',
        maxCount: 2,
        stationName: 'Cafeteria Desk',
        eligiblePlans: ['team_pass'], // Only team_pass has this perk
        isActive: true,
      },
    ];

    const saved = await db.updateRedemptionItems('2026', configuredPerks);
    assert.equal(saved.length, 3);
    assert.deepEqual(saved[0].eligiblePlans, ['team_pass', 'team_pass_meals']);
    assert.deepEqual(saved[1].eligiblePlans, ['team_pass_meals']);
  });

  await t.test('2. Both plans can redeem Swag (granted to both plans)', async () => {
    const resStd = await db.redeemItem('2026', 'TOKEN-STD-001', 'swag_bag_badge', 'vol-1');
    assert.equal(resStd.success, true);
    assert.equal(resStd.participantName, 'Aarav Kumar');
    assert.equal(resStd.remainingCount, 0);

    const resMeals = await db.redeemItem('2026', 'TOKEN-MEALS-001', 'swag_bag_badge', 'vol-1');
    assert.equal(resMeals.success, true);
    assert.equal(resMeals.participantName, 'Diya Patel');
  });

  await t.test('3. Team Pass (₹499) builder is blocked from unassigned meal perk', async () => {
    await assert.rejects(
      async () => {
        await db.redeemItem('2026', 'TOKEN-STD-001', 'day1_lunch_buffet', 'vol-1');
      },
      (err) => {
        assert.ok(String(err).includes("not included in the 'team_pass' registration plan"));
        return true;
      }
    );
  });

  await t.test('4. Team Pass + Meals builder successfully redeems meal perk', async () => {
    const res = await db.redeemItem('2026', 'TOKEN-MEALS-001', 'day1_lunch_buffet', 'vol-1');
    assert.equal(res.success, true);
    assert.equal(res.itemType, 'day1_lunch_buffet');
    assert.equal(res.remainingCount, 0);
  });

  await t.test('5. Admin grants lunch perk to Team Pass and verifies immediate access', async () => {
    const current = await db.getRedemptionItems('2026');
    const updated = current.map((item) =>
      item.key === 'day1_lunch_buffet'
        ? { ...item, eligiblePlans: ['team_pass', 'team_pass_meals'] }
        : item
    );
    await db.updateRedemptionItems('2026', updated);

    // Now Team Pass builder can redeem lunch!
    const res = await db.redeemItem('2026', 'TOKEN-STD-001', 'day1_lunch_buffet', 'vol-1');
    assert.equal(res.success, true);
    assert.equal(res.participantName, 'Aarav Kumar');
  });

  await t.test('6. Quota enforcement and pause toggle', async () => {
    // Already claimed 1 lunch, maxCount is 1 -> duplicate fails
    await assert.rejects(
      async () => {
        await db.redeemItem('2026', 'TOKEN-STD-001', 'day1_lunch_buffet', 'vol-1');
      },
      (err) => {
        assert.ok(String(err).includes('maximum redemption limit'));
        return true;
      }
    );

    // Paused perk is blocked for everyone
    const current = await db.getRedemptionItems('2026');
    const paused = current.map((item) =>
      item.key === 'midnight_coffee_snack' ? { ...item, isActive: false } : item
    );
    await db.updateRedemptionItems('2026', paused);

    await assert.rejects(
      async () => {
        await db.redeemItem('2026', 'TOKEN-STD-001', 'midnight_coffee_snack', 'vol-1');
      },
      (err) => {
        assert.ok(String(err).includes('not currently active'));
        return true;
      }
    );
  });

  await t.test('7. Redemption telemetry aggregates counts accurately', async () => {
    const stats = await db.getRedemptionStats('2026');
    assert.equal(stats.totalRedemptions, 4); // 2 swag + 2 lunch
    assert.equal(stats.redemptions['swag_bag_badge'], 2);
    assert.equal(stats.redemptions['day1_lunch_buffet'], 2);
    assert.equal(Array.isArray(stats.recentRedemptions), true);
    assert.equal(stats.recentRedemptions.length, 4);
  });
});

test('strict perk reads fail closed while public catalog keeps its fallback', async () => {
  let error = { message: 'temporary read failure' };
  let data = null;
  const client = { from: () => ({
    select() { return this; },
    eq() { return this; },
    async maybeSingle() { return { data, error }; },
  }) };
  const service = new RedemptionsService({ client }, {});
  await assert.rejects(service.getRedemptionItems('2026', { strict: true }), /Unable to load perk settings/);
  assert.ok((await service.getRedemptionItems('2026')).length > 0);
  error = null;
  data = { redemption_items: [{ key: 'current-catalog-item' }] };
  assert.deepEqual(await service.getRedemptionItems('2026', { strict: true }), data.redemption_items);
});
