import test from 'node:test';
import assert from 'node:assert/strict';
import { JudgingService } from '../src/services/database/judging.ts';

const floor = { id: 'fixture-floor', kind: 'floor', status: 'open', judge_ids: [], min_reviews: 1 };
function fixture({ failLaterEvaluationPage = false } = {}) {
  const squad = { id: 'fixture-team', team_name: 'Fixture Team', domain_tags: ['software'], status: 'confirmed' };
  const index = Array.from({ length: 1001 }, (_, i) => String(i).padStart(5, '0'));
  const rows = {
    teams: [squad],
    profiles: [{ id: 'judge-01000', full_name: 'Fixture Judge', expertise_domains: ['software'] }],
    team_staff_assignments: [{ id: 'fixture-assignment', team_id: squad.id, staff_id: 'judge-01000' }],
    evaluations: index.map(id => ({
      id, team_id: squad.id, judge_id: `judge-${id}`, total_score: 70, status: 'submitted',
      score_innovation: 20, score_feasibility: 20, score_presentation: 15, score_impact: 15,
    })),
    squad_presentation_rankings: index.map(id => ({ id, presenting_team_id: squad.id, ranking_user_id: `viewer-${id}`, total_score: 8 })),
  };
  return new JudgingService({
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      let after;
      const builder = {
        select: () => builder, eq: () => builder, in: () => builder, order: () => builder,
        gt: (column, id) => { assert.equal(column, 'id'); after = id; return builder; },
        limit: async max => failLaterEvaluationPage && table === 'evaluations' && after
          ? { data: null, error: {} }
          : { data: rows[table].filter(row => after === undefined || row.id > after)
              .slice(0, Math.min(max, 1000)), error: null },
        then: resolve => Promise.resolve({ data: rows[table].slice(0, 1000), error: null }).then(resolve),
      };
      return builder;
    } },
  }, {
    getEventConfig: async () => ({ status: 'EVALUATION' }),
    juryWorkflow: () => ({
      context: async () => ({ round: floor, finalistIds: [] }),
      state: async () => ({ rounds: [floor], finalistIds: [] }),
    }),
  });
}

test('judging reports include reviews and votes after the first response page', async () => {
  const service = fixture();
  const matrix = await service.getJudgingMatrix('fixture-edition');
  assert.equal(matrix.matrix[0].completedCount, 1);
  const leaderboard = await service.getGlobalLeaderboard('fixture-edition', 'floor');
  assert.equal(leaderboard.leaderboard[0].evaluationsCount, 1001);
  assert.equal(leaderboard.audienceChoiceRankings[0].ballotCount, 1001);
});

test('a later unreadable review page blocks the judging report instead of giving partial rankings', async () => {
  const service = fixture({ failLaterEvaluationPage: true });
  await assert.rejects(service.getJudgingMatrix('fixture-edition'), /Unable to load judging evaluations/);
  await assert.rejects(service.getGlobalLeaderboard('fixture-edition', 'floor'), /Unable to load leaderboard evaluations/);
});
