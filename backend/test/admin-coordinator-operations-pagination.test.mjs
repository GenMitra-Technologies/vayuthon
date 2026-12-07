import test from 'node:test';
import assert from 'node:assert/strict';
import { CoordinatorOperationsService } from '../src/services/database/coordinator-operations.ts';

const tables = ['coordinator_assignments', 'operational_incidents'];
const makeRows = table => Array.from({ length: 205 }, (_, i) => ({
  id: `${table}-${String(205 - i).padStart(3, '0')}`,
  status: i === 204 ? 'open' : 'resolved',
  created_at: '2026-12-19T03:30:00.000Z',
}));

function source(failedTable) {
  const client = { from(table) {
    assert.ok(tables.includes(table));
    const rows = makeRows(table);
    const order = [];
    let cap = rows.length;
    const q = {
      select: () => q,
      eq(column, value) { assert.deepEqual([column, value], ['edition_slug', 'fixture-edition']); return q; },
      order(column, { ascending }) { order.push([column, ascending]); return q; },
      limit(value) { cap = value; return q; },
      async range(from, to) {
        assert.deepEqual(order, [['created_at', false], ['id', false]]);
        if (table === failedTable && from > 0) return { data: null, error: { message: 'Fixture later page failed' } };
        return { data: rows.slice(from, Math.min(to + 1, from + 100)), count: rows.length, error: null };
      },
      then(resolve) { return Promise.resolve({ data: rows.slice(0, cap), error: null }).then(resolve); },
    };
    return q;
  } };
  return new CoordinatorOperationsService({ isLive: true, client, assertCanExecute() {} }, {});
}

test('admin operations loads both lists through their older open records', async () => {
  const { assignments, incidents } = await source().listCoordinatorOperations('fixture-edition');
  assert.equal(assignments.length, 205);
  assert.equal(incidents.length, 205);
  assert.equal(assignments.at(-1).id, 'coordinator_assignments-001');
  assert.equal(incidents.at(-1).id, 'operational_incidents-001');
  assert.equal(incidents.at(-1).status, 'open');
});

test('either failed operations list page rejects rather than returning part of the overview', async () => {
  for (const table of tables) {
    await assert.rejects(source(table).listCoordinatorOperations('fixture-edition'), /Fixture later page failed/);
  }
});
