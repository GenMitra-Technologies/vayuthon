import test from 'node:test';
import assert from 'node:assert/strict';
import { CoordinatorOperationsService } from '../src/services/database/coordinator-operations.ts';

function fixture(failAfterFirstPage = false) {
  const rows = Array.from({ length: 34 }, (_, i) => ({
    id: `fixture-${String(34 - i).padStart(3, '0')}`,
    title: `Fixture incident ${i + 1}`,
    status: i === 33 ? 'open' : 'resolved',
    created_at: '2026-12-19T03:30:00Z',
  }));
  const calls = [];
  const client = { from(table) {
    assert.equal(table, 'operational_incidents');
    const orders = [];
    let cap = rows.length;
    const query = {
      select: () => query,
      eq(key, value) { assert.deepEqual([key, value], ['edition_slug', 'fixture-edition']); return query; },
      or(value) { assert.equal(value, 'reported_by.eq.fixture-coordinator,assigned_to.eq.fixture-coordinator'); return query; },
      order(key, { ascending }) { orders.push([key, ascending]); return query; },
      limit(value) { cap = value; return query; },
      async range(from, to) {
        assert.deepEqual(orders, [['created_at', false], ['id', false]]);
        calls.push(from);
        if (failAfterFirstPage && from > 0) return { data: null, error: { message: 'Fixture incident page failed' } };
        return { data: rows.slice(from, Math.min(to + 1, from + 20)), count: rows.length, error: null };
      },
      then(resolve) { return Promise.resolve({ data: rows.slice(0, cap), error: null }).then(resolve); },
    };
    return query;
  } };
  return {
    rows, calls,
    service: new CoordinatorOperationsService({ assertCanExecute() {}, isLive: true, client }, {}),
  };
}

test('the dedicated coordinator incident list includes open reports older than the newest 30', async () => {
  const f = fixture();
  const entries = await f.service.listCoordinatorIncidents('fixture-coordinator', 'fixture-edition');
  assert.deepEqual(entries, f.rows);
  assert.equal(entries.at(-1).status, 'open');
  assert.deepEqual(f.calls, [0, 20]);
});

test('an unavailable later incident page fails instead of returning incomplete results', async () => {
  const f = fixture(true);
  await assert.rejects(f.service.listCoordinatorIncidents('fixture-coordinator', 'fixture-edition'), /Fixture incident page failed/);
});
