import test from 'node:test';
import assert from 'node:assert/strict';
import { PresentationsService } from '../src/services/database/presentations.ts';

function fixture(replies) {
  return new PresentationsService({
    isLive: true,
    assertCanExecute() {},
    client: { from: table => ({ select: () => ({ eq: async () => replies[table] }) }) },
  }, { getEventConfig: async () => ({ presentation_rankings_published: true }) });
}

const rankings = { data: [{ presenting_team_id: 'fixture-team', scores: { overall: 8 }, total_score: 8 }], error: null };
const teams = { data: [{ id: 'fixture-team', team_name: 'Fixture Team' }], error: null };

test('a failed ballot or team read is not presented as verified published scores', async () => {
  await assert.rejects(fixture({ squad_presentation_rankings: { data: null, error: {} }, teams }).getPublishedPresentationResults('fixture'),
    /Unable to load published ballots/);
  await assert.rejects(fixture({ squad_presentation_rankings: rankings, teams: { data: null, error: {} } }).getPublishedPresentationResults('fixture'),
    /Unable to load teams/);
  const available = await fixture({ squad_presentation_rankings: rankings, teams }).getPublishedPresentationResults('fixture');
  assert.equal(available.published, true);
  assert.equal(available.results[0].finalScore, 8);
  assert.equal(available.results[0].teamName, 'Fixture Team');
  assert.deepEqual(await fixture({ squad_presentation_rankings: { data: [], error: null }, teams }).getPublishedPresentationResults('fixture'),
    { published: true, results: [] });
});
