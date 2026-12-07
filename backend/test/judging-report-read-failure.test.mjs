import test from 'node:test';
import assert from 'node:assert/strict';
import { JudgingService } from '../src/services/database/judging.ts';

const floor = { id: 'fixture-floor', kind: 'floor', status: 'open', judge_ids: [], min_reviews: 1 };
function fixture(failed, { empty = false } = {}) {
  const rows = {
    teams: empty ? [] : [{ id: 'fixture-team', team_name: 'Fixture Team', domain_tags: ['software'], status: 'confirmed' }],
    profiles: [{ id: 'fixture-judge', full_name: 'Fixture Judge', email: 'judge@example.test', expertise_domains: ['software'] }],
    team_staff_assignments: [{ id: 'fixture-assignment', team_id: 'fixture-team', staff_id: 'fixture-judge' }],
    evaluations: [{ id: 'fixture-evaluation', team_id: 'fixture-team', judge_id: 'fixture-judge',
      status: 'submitted', total_score: 70, score_innovation: 20, score_feasibility: 20, score_presentation: 15, score_impact: 15 }],
    squad_presentation_rankings: [],
  };
  return new JudgingService({
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      const response = failed === table ? { data: null, error: {} } : { data: rows[table], error: null };
      const chain = {
        select: () => chain, eq: () => chain, in: () => chain, order: () => chain,
        gt: () => ({ limit: async () => ({ data: [], error: null }) }),
        limit: async () => response,
        then: resolve => Promise.resolve(response).then(resolve),
      };
      return chain;
    } },
  }, {
    getEventConfig: async () => ({ status: 'EVALUATION' }),
    juryWorkflow: () => ({
      context: async () => ({ round: floor, finalistIds: [] }),
      state: async () => ({ rounds: [floor], finalistIds: [] }),
    }),
  });
}

test('the judging matrix never turns a failed response into missing judges or reviews', async () => {
  for (const table of ['teams', 'profiles', 'team_staff_assignments', 'evaluations']) {
    await assert.rejects(fixture(table).getJudgingMatrix('fixture-event'), /Unable to load .*judging|Unable to load .*evaluation|Unable to load .*assignment/i);
  }
  const verified = await fixture().getJudgingMatrix('fixture-event');
  assert.equal(verified.totalSquads, 1);
  assert.equal(verified.matrix[0].completedCount, 1);
  assert.equal(verified.matrix[0].assignedJudges[0].judgeName, 'Fixture Judge');
  assert.deepEqual((await fixture(undefined, { empty: true }).getJudgingMatrix('fixture-event')).matrix, []);
});

test('leaderboard calculation stops if any required judging report is unavailable', async () => {
  for (const table of ['teams', 'evaluations', 'squad_presentation_rankings', 'profiles']) {
    await assert.rejects(fixture(table).getGlobalLeaderboard('fixture-event', 'floor'), /Unable to load .*leaderboard|Unable to load .*evaluation/i);
  }
  assert.deepEqual((await fixture(undefined, { empty: true }).getGlobalLeaderboard('fixture-event', 'floor')).leaderboard, []);
});
