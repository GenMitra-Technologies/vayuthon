import test from 'node:test';
import assert from 'node:assert/strict';
import { CoordinatorOperationsService } from '../src/services/database/coordinator-operations.ts';

const filters = { status: 'open', category: 'logistics', severity: 'high' };
const complaints = Array.from({ length: 1001 }, (_, i) => ({
  id: `fixture-${String(1001 - i).padStart(4, '0')}`,
  created_at: '2026-12-19T03:30:00Z',
  ...filters,
}));

function fixture(outage = false) {
  const pages = [];
  const client = {
    from(table) {
      assert.equal(table, 'squad_complaints');
      const applied = {};
      const order = [];
      const query = {
        select: () => query,
        eq(column, value) { applied[column] = value; return query; },
        order(column, options) { order.push([column, options.ascending]); return query; },
        async range(from, to) {
          assert.deepEqual(applied, { edition_slug: 'fixture-edition', ...filters });
          assert.deepEqual(order, [['created_at', false], ['id', false]]);
          pages.push(from);
          if (outage && from >= 900) return { data: null, error: { message: 'Fixture complaint page failed' } };
          return { data: complaints.slice(from, Math.min(to + 1, from + 180)), count: complaints.length, error: null };
        },
        then(resolve) {
          assert.deepEqual(applied, { edition_slug: 'fixture-edition', ...filters });
          return Promise.resolve({ data: complaints.slice(0, 1000), error: null }).then(resolve);
        },
      };
      return query;
    },
  };
  return { pages, service: new CoordinatorOperationsService({ client, isLive: true, assertCanExecute() {} }, {}) };
}

test('filtered complaint lists can include older open reports beyond the default row cap', async () => {
  const f = fixture();
  const rows = await f.service.listAdminComplaints('fixture-edition', filters);
  assert.equal(rows.length, complaints.length);
  assert.equal(rows.at(-1).id, 'fixture-0001');
  assert.deepEqual(f.pages, [0, 180, 360, 540, 720, 900]);
});

test('an unreadable later complaint page rejects instead of presenting a partial list', async () => {
  const { service } = fixture(true);
  await assert.rejects(service.listAdminComplaints('fixture-edition', filters), /Fixture complaint page failed/);
});
