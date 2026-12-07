import test from 'node:test';
import assert from 'node:assert/strict';
import { PresentationsService } from '../src/services/database/presentations.ts';

const squad = { id: 'fixture-presenter', team_name: 'Fixture Presenter', submissions: [] };
function fixture({ presenter = { data: squad, error: null }, ballot = { data: null, error: null }, enabled = true } = {}) {
  const service = new PresentationsService({
    assertCanExecute() {}, isLive: true, client: { from(table) {
      const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => {
        assert.ok(['teams', 'squad_presentation_rankings'].includes(table));
        return table === 'teams' ? presenter : ballot;
      } };
      return builder;
    } },
  }, {
    getEventConfig: async () => ({ presenting_team_id: squad.id, presentation_ranking_enabled: enabled }),
    getTeamForUser: async () => ({ id: 'another-fixture-team' }),
  });
  return () => service.getActivePresentation('fixture-user', 'fixture@example.test', 'fixture-edition');
}

test('live presenter read failures are not reported as a missing stage', async () => {
  await assert.rejects(fixture({ presenter: { data: null, error: {} } })(), /Unable to load the active presentation/);
});

test('unavailable saved ballots are not reported as unsubmitted', async () => {
  await assert.rejects(fixture({ ballot: { data: null, error: {} } })(), /Unable to verify your saved ballot/);
});

test('a verified absent ballot is not an outage and a disabled stage remains disabled', async () => {
  const active = await fixture()();
  assert.equal(active.presenting.id, squad.id);
  assert.equal(active.myRanking, null);
  const inactive = await fixture({ enabled: false, presenter: { data: null, error: {} } })();
  assert.equal(inactive.enabled, false);
});
