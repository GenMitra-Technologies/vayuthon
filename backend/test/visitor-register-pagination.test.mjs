import test from 'node:test';
import assert from 'node:assert/strict';
import { VisitorsService } from '../src/services/database/visitors.ts';

function fixture({ failAfterFirst = false } = {}) {
  const edition = 'fixture-event';
  const visitors = Array.from({ length: 1203 }, (_, index) => ({
    id: String(index).padStart(5, '0'),
    checked_in_at: new Date(Date.UTC(2026, 11, 19, 3, (index % 600))).toISOString(),
    fee: index % 3 === 0 ? 0 : 100,
    payment_status: index % 3 === 0 ? 'not_required' : 'paid',
    payment_method: index % 3 === 0 ? null : index % 3 === 1 ? 'cash' : 'upi',
  }));
  return { edition, db: new VisitorsService({
    isLive: true,
    assertCanExecute() {},
    client: { from: table => {
      assert.equal(table, 'visitors');
      let after;
      const chain = {
        select: () => chain,
        eq: (key, value) => {
          assert.deepEqual([key, value], ['edition_slug', edition]);
          return chain;
        },
        order: () => chain,
        gt: (key, value) => {
          assert.equal(key, 'id');
          after = value;
          return chain;
        },
        limit: async (pageSize = 1000) => {
          if (after && failAfterFirst) return { data: null, error: {} };
          return { data: visitors.filter(visitor => after === undefined || visitor.id > after).slice(0, Math.min(pageSize, 1000)), error: null };
        },
        then: resolve => Promise.resolve({ data: visitors.slice(0, 1000), error: null }).then(resolve),
      };
      return chain;
    } },
  }) };
}

test('visitor register keeps all edition records in arrival order beyond a response cap', async () => {
  const { db, edition } = fixture();
  const visitors = await db.listVisitors(edition);
  assert.equal(visitors.length, 1203);
  assert.equal(new Set(visitors.map(visitor => visitor.id)).size, 1203);
  assert.equal(visitors.filter(visitor => visitor.payment_method === 'cash').reduce((sum, visitor) => sum + visitor.fee, 0), 40100);
  assert.equal(visitors.filter(visitor => visitor.payment_method === 'upi').reduce((sum, visitor) => sum + visitor.fee, 0), 40100);
  assert.ok(visitors.every((visitor, index) => index === 0 || (
    (Date.parse(visitors[index - 1].checked_in_at) - Date.parse(visitor.checked_in_at)) > 0 ||
    (visitors[index - 1].checked_in_at === visitor.checked_in_at && visitors[index - 1].id > visitor.id)
  )));
});

test('an unreadable later visitor page does not return an incomplete register', async () => {
  const { db, edition } = fixture({ failAfterFirst: true });
  await assert.rejects(db.listVisitors(edition), /Unable to load the visitor register/);
});
