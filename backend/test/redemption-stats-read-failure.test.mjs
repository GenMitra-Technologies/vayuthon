import test from 'node:test';
import assert from 'node:assert/strict';
import { RedemptionsService } from '../src/services/database/redemptions.ts';

function fixture({ fail, empty = false } = {}) {
  return new RedemptionsService({
    client: {
      from: table => ({
        select: columns => ({
          eq: (column, value) => table === 'participants'
            ? { not: async (timestamp, operator, operand) => {
              assert.deepEqual([column, value, timestamp, operator, operand], ['edition_slug', 'fixture', 'checked_in_at', 'is', null]);
              return fail === 'checkins' ? { count: null, error: {} } : { count: 0, error: null };
            } }
            : columns === 'id, item_type'
              ? { order: () => ({
                limit: async () => fail === 'totals' ? { data: null, error: {} }
                  : { data: empty ? [] : [{ id: 'claim-1', item_type: 'meal' }], error: null },
                gt: () => ({ limit: async () => ({ data: [], error: null }) }),
              }) }
              : { order: () => ({ limit: async () => fail === 'recent'
                ? { data: null, error: {} } : { data: [], error: null } }) },
        }),
      }),
    },
  }, {});
}

test('failed claims, check-in, and history reads never return a verified zero snapshot', async () => {
  for (const fail of ['totals', 'checkins', 'recent']) {
    await assert.rejects(fixture({ fail }).getRedemptionStats('fixture'), /Unable to load redemption stats/);
  }
  assert.deepEqual(await fixture({ empty: true }).getRedemptionStats('fixture'), {
    totalCheckedIn: 0, totalRedemptions: 0, redemptions: {}, recentRedemptions: [],
  });
  assert.deepEqual((await fixture().getRedemptionStats('fixture')).redemptions, { meal: 1 });
});
