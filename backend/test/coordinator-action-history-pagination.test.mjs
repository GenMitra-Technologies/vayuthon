import test from 'node:test';
import assert from 'node:assert/strict';
import { CoordinatorOperationsService } from '../src/services/database/coordinator-operations.ts';

const actions = Array.from({ length: 1001 }, (_, i) => ({
  id: `fixture-${1001 - i}`,
  created_at: '2026-12-19T03:30:00Z',
  coordinator: { id: 'coordinator-fixture' },
}));

function fixture(coordinatorId, outage = false) {
  const pageStarts = [];
  const connection = {
    isLive: true,
    assertCanExecute() {},
    client: {
      from(table) {
        assert.equal(table, 'coordinator_actions');
        const filters = {};
        const orders = [];
        const checkFilters = () => assert.deepEqual(filters, {
          edition_slug: 'fixture-edition',
          ...(coordinatorId ? { coordinator_id: coordinatorId } : {}),
        });
        const query = {
          select() { return query; },
          eq(column, value) { filters[column] = value; return query; },
          order(column, options) { orders.push([column, options.ascending]); return query; },
          async range(from, to) {
            checkFilters();
            assert.deepEqual(orders, [['created_at', false], ['id', false]]);
            pageStarts.push(from);
            if (outage && from > 0) return { data: null, error: { message: 'Fixture action page failed' } };
            return { data: actions.slice(from, Math.min(to + 1, from + 250)), count: actions.length, error: null };
          },
          then(resolve) {
            checkFilters();
            return Promise.resolve({ data: actions.slice(0, 1000), error: null }).then(resolve);
          },
        };
        return query;
      },
    },
  };
  return { pageStarts, service: new CoordinatorOperationsService(connection, {}) };
}

for (const coordinatorId of [undefined, 'coordinator-fixture']) {
  test(`action history reads past the row cap ${coordinatorId ? 'for one coordinator' : 'for the whole edition'}`, async () => {
    const { pageStarts, service } = fixture(coordinatorId);
    const rows = await service.listCoordinatorActions('fixture-edition', coordinatorId);
    assert.deepEqual(rows, actions);
    assert.deepEqual(pageStarts, [0, 250, 500, 750, 1000]);
  });
}

test('action history rejects a later page failure instead of returning an incomplete list', async () => {
  const { service } = fixture(undefined, true);
  await assert.rejects(service.listCoordinatorActions('fixture-edition'), /Fixture action page failed/);
});
