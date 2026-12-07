import assert from 'node:assert/strict';
import test from 'node:test';
import { coordinatorRouter } from '../src/routes/coordinator.ts';
import { CoordinatorOperationsService } from '../src/services/database/coordinator-operations.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';

test('coordinator status changes preserve a completion note unless a note was supplied', async t => {
  const task = { id: 'fixture-task', coordinator_id: 'fixture-coordinator', status: 'done', completion_note: 'Desk handover recorded.' };
  mockStorage.coordinatorAssignments.push(task);
  t.after(() => {
    const position = mockStorage.coordinatorAssignments.indexOf(task);
    if (position !== -1) mockStorage.coordinatorAssignments.splice(position, 1);
  });
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({
    id: 'fixture-coordinator', email: 'ops@example.test', fullName: 'Fixture Coordinator', role: 'coordinator',
  }));
  t.mock.method(DatabaseService.prototype, 'getCoordinatorCapabilities', async () => ({
    can_manage_operations: true, can_manage_content: false,
  }));
  const request = body => coordinatorRouter.request('/assignments/fixture-task', {
    method: 'PATCH', headers: { Authorization: 'Bearer fixture-session', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'fixture-edition' });
  const changed = await request({ status: 'in_progress' });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).assignment.completion_note, 'Desk handover recorded.');
  const cleared = await request({ status: 'done', completionNote: '' });
  assert.equal(cleared.status, 200);
  assert.equal((await cleared.json()).assignment.completion_note, null);
});

function fixture(unavailable) {
  return new CoordinatorOperationsService({
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      const isCount = ['teams', 'participants', 'visitors'].includes(table);
      const result = isCount
        ? { count: table === unavailable ? null : 0, error: null }
        : { data: table === unavailable ? null : [], error: null };
      const chain = { select: () => chain, eq: () => chain, order: () => chain,
        or: () => chain, not: () => chain, limit: () => chain,
        then: resolve => Promise.resolve(result).then(resolve) };
      return chain;
    } },
  }, {});
}

test('coordinator counts and lists do not substitute zero or empty for unavailable data', async () => {
  for (const table of ['teams', 'participants', 'visitors']) {
    await assert.rejects(fixture(table).getCoordinatorSummary('fixture-edition'), /Unable to verify coordinator counts/);
    await assert.rejects(fixture(table).getCoordinatorOverview('fixture-coordinator', 'fixture-edition'), /Unable to verify coordinator counts/);
  }
  for (const table of ['coordinator_assignments', 'operational_incidents']) {
    await assert.rejects(fixture(table).getCoordinatorOverview('fixture-coordinator', 'fixture-edition'), /Unable to load coordinator overview/);
  }
  assert.deepEqual(await fixture().getCoordinatorOverview('fixture-coordinator', 'fixture-edition'), {
    assignments: [], incidents: [], counts: { squads: 0, builders: 0, verifiedVisitors: 0 },
  });
});
