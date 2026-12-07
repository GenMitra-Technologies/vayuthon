import test from 'node:test';
import assert from 'node:assert/strict';
import { RedemptionsService } from '../src/services/database/redemptions.ts';

function fixture({ failAfterFirst = false } = {}) {
  const claims = Array.from({ length: 1251 }, (_, index) => ({
    id: String(index).padStart(5, '0'),
    item_type: index % 2 ? 'fixture_meal' : 'fixture_swag',
  }));
  const requests = [];
  const db = new RedemptionsService({
    client: {
      from: table => ({
        select: (columns, options) => ({
          eq: (field, value) => {
            assert.equal(field, 'edition_slug');
            assert.equal(value, 'fixture-edition');
            if (table === 'participants') return { not: async (...predicate) => {
              assert.deepEqual(predicate, ['checked_in_at', 'is', null]);
              return { count: 17, error: null };
            } };
            if (columns.includes('redeemed_at')) return { order: () => ({ limit: async limit => {
              assert.equal(limit, 100);
              return { data: [], error: null };
            } }) };
            const selectPage = (from = 0, to = 999) => ({
              data: claims.slice(from, Math.min(to + 1, from + 1000)),
              count: options?.count === 'exact' ? claims.length : null,
              error: null,
            });
            let after;
            const read = {
              then: resolve => Promise.resolve(selectPage()).then(resolve),
              order: orderedBy => {
                assert.equal(orderedBy, 'id');
                return read;
              },
              gt: (column, id) => {
                assert.equal(column, 'id');
                after = id;
                return read;
              },
              limit: async limit => {
                requests.push({ after, limit });
                if (failAfterFirst && after) return { data: null, error: {} };
                const from = after === undefined ? 0 : claims.findIndex(claim => claim.id > after);
                return from === -1 ? { data: [], error: null } : selectPage(from, from + limit - 1);
              },
            };
            return read;
          },
        }),
      }),
    },
  }, {});
  return { db, requests };
}

test('claims stats count an edition beyond one database response page', async () => {
  const { db, requests } = fixture();
  const stats = await db.getRedemptionStats('fixture-edition');
  assert.equal(stats.totalCheckedIn, 17);
  assert.equal(stats.totalRedemptions, 1251);
  assert.deepEqual(stats.redemptions, { fixture_meal: 625, fixture_swag: 626 });
  assert.ok(requests.length > 1);
});

test('a failed later claims page does not become a partial verified count', async () => {
  const { db } = fixture({ failAfterFirst: true });
  await assert.rejects(db.getRedemptionStats('fixture-edition'), /Unable to load redemption stats/);
});
