import test from 'node:test';
import assert from 'node:assert/strict';
import { JudgingService } from '../src/services/database/judging.ts';

function fixture({ unavailable, released = true, noSession = false, sameTeam = true } = {}) {
  const tables = [];
  const response = table => {
    if (table === unavailable) return { data: null, error: {} };
    const data = {
      profiles: { role: 'captain', email: 'builder@example.test' },
      teams: { captain_user_id: sameTeam ? 'builder' : 'different', participants: [] },
      evaluations: [],
      jury_deliberations: noSession ? null : { id: 'deliberation', top_squad_ids: [], status: 'open' },
      jury_deliberation_votes: [],
    };
    return { data: data[table], error: null };
  };
  const client = { from(table) {
    tables.push(table);
    const query = {
      select: () => query, eq: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => response(table),
      then: resolve => Promise.resolve(response(table)).then(resolve),
    };
    return query;
  } };
  const service = new JudgingService({ assertCanExecute() {}, client, isLive: true }, {
    getEventConfig: async () => ({ status: 'RESULTS_PUBLISHED', feedback_released: released }),
    juryWorkflow: () => ({ state: async () => ({ rounds: [{ id: 'final', kind: 'final', status: 'closed', judge_ids: ['reviewer'] }] }) }),
    getGlobalLeaderboard: async () => ({ leaderboard: [] }),
  });
  return { service, tables };
}

test('feedback outages are not substituted with access denial or an empty released report', async () => {
  for (const unavailable of ['profiles', 'teams', 'evaluations']) {
    await assert.rejects(fixture({ unavailable }).service.getSquadFeedback('squad', 'builder', 'fixture'), /Unable to (verify|load) squad feedback/);
  }
});

test('feedback still requires release and authorized squad access', async () => {
  const closed = fixture({ released: false });
  assert.equal((await closed.service.getSquadFeedback('squad', 'builder', 'fixture')).gateOpen, false);
  assert.deepEqual(closed.tables, []);
  const other = fixture({ sameTeam: false });
  await assert.rejects(other.service.getSquadFeedback('squad', 'builder', 'fixture'), /Access denied/);
  assert.ok(!other.tables.includes('evaluations'));
  const empty = await fixture().service.getSquadFeedback('squad', 'builder', 'fixture');
  assert.equal(empty.gateOpen, true);
  assert.equal(empty.evaluationsCount, 0);
});

test('deliberation distinguishes an unavailable session or ballot list from verified absence', async () => {
  await assert.rejects(fixture({ unavailable: 'jury_deliberations' }).service.getCurrentJuryDeliberation('fixture'), /Unable to load jury deliberation/);
  await assert.rejects(fixture({ unavailable: 'jury_deliberation_votes' }).service.getCurrentJuryDeliberation('fixture'), /Unable to load jury deliberation votes/);
  assert.equal(await fixture({ noSession: true }).service.getCurrentJuryDeliberation('fixture'), null);
  const reviewer = fixture({ unavailable: 'jury_deliberation_votes' });
  assert.deepEqual(await reviewer.service.getCurrentJuryDeliberation('fixture', 'reviewer'), { status: 'open' });
  assert.ok(!reviewer.tables.includes('jury_deliberation_votes'));
});
