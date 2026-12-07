import test from 'node:test';
import assert from 'node:assert/strict';
import { PresentationsService } from '../src/services/database/presentations.ts';

const edition = 'fixture-edition';
const round = { id: 'fixture-round', kind: 'floor' };
function fixture(failTable, failLater = false) {
  const keys = Array.from({ length: 1001 }, (_, i) => String(i).padStart(5, '0'));
  const rows = {
    teams: [{ id: 'fixture-team', team_name: 'Fixture Team', status: 'confirmed' }],
    participants: keys.map(id => ({ id, team_id: 'fixture-other-team' })),
    evaluations: keys.map(id => ({ id, team_id: 'fixture-team', judge_id: id, total_score: 72, status: 'submitted' })),
    squad_presentation_rankings: keys.map(id => ({ id, presenting_team_id: 'fixture-team', total_score: 8, scores: { overall: 8 } })),
  };
  return new PresentationsService({
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      let after;
      const builder = {
        select: () => builder, eq: () => builder, in: () => builder, order: () => builder,
        gt: (key, value) => { assert.equal(key, 'id'); after = value; return builder; },
        limit: async max => failTable === table && (!failLater || after)
          ? { data: null, error: {} }
          : { data: rows[table].filter(row => after === undefined || row.id > after)
              .slice(0, Math.min(max, 1000)), error: null },
        then: resolve => Promise.resolve(failTable === table && !failLater
          ? { data: null, error: {} } : { data: rows[table].slice(0, 1000), error: null }).then(resolve),
      };
      return builder;
    } },
  }, {
    getEventConfig: async () => ({ presenting_team_id: 'fixture-team', presentation_ranking_enabled: true }),
    juryWorkflow: () => ({ context: async () => ({ round }) }),
    listPresentationStages: async () => [],
  });
}

test('admin presentation totals include ballots, reviews, and eligible voters beyond one page', async () => {
  const service = fixture();
  const overview = await service.getAdminPresentationOverview(edition);
  assert.equal(overview.currentStats.ballotCount, 1001);
  assert.equal(overview.currentStats.eligibleVoterCount, 1001);
  const master = await service.getMasterPresentationScoreSheet(edition);
  assert.equal(master.masterSheet[0].juryMetrics.evaluationsCount, 1001);
  assert.equal(master.masterSheet[0].peerMetrics.ballotCount, 1001);
});

test('admin presentation reports reject missing results rather than returning partial counts', async () => {
  for (const table of ['teams', 'participants', 'squad_presentation_rankings'])
    await assert.rejects(fixture(table).getAdminPresentationOverview(edition), /Unable to load .*presentation/);
  await assert.rejects(fixture('evaluations', true).getMasterPresentationScoreSheet(edition), /Unable to load .*presentation/);
});
