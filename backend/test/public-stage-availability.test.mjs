import test from 'node:test';
import assert from 'node:assert/strict';
import { ShowcaseService } from '../src/services/database/showcase.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { contentRouter } from '../src/routes/content.ts';

const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'fixture-edition' };

test('a public stage read failure is not a successful empty projector feed', async (t) => {
  t.mock.method(DatabaseService.prototype, 'getEventConfig', async () => ({
    presentation_ranking_enabled: true,
    presenting_team_id: 'one',
  }));
  let fail = true;
  t.mock.method(DatabaseService.prototype, 'getShowcaseSquads', async (edition, options) => {
    if (fail) throw new Error('Fixture queue unavailable');
    assert.equal(edition, 'fixture-edition');
    assert.deepEqual(options, { includeVotes: false });
    return [{ id: 'one', name: 'Presenter' }, { id: 'two', name: 'On Deck' }];
  });

  const outage = await contentRouter.request('/stage', {}, env);
  assert.equal(outage.status, 503);
  assert.equal(outage.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await outage.json(), {
    success: false, error: 'The live stage is temporarily unavailable. Please try again.',
  });

  fail = false;
  const response = await contentRouter.request('/stage', {}, env);
  assert.equal(response.status, 200);
  const stage = await response.json();
  assert.equal(stage.isLive, true);
  assert.equal(stage.presenting.name, 'Presenter');
  assert.deepEqual(stage.upcoming.map((team) => team.name), ['On Deck']);
});

test('the projector can read the queue when audience vote counts are unavailable', async () => {
  const queries = [];
  const client = { from(table) {
    queries.push(table);
    let cursor;
    const q = {
      select: () => q, in: () => q, eq: () => q, order: () => q,
      gt(_, value) { cursor = value; return q; },
      async limit() {
        if (table === 'community_votes') return { data: null, error: new Error('Fixture votes unavailable') };
        return { data: cursor ? [] : [{ id: 'one', team_name: 'Presenter' }], error: null };
      },
    };
    return q;
  } };
  const showcase = new ShowcaseService({ client }, {});
  const teams = await showcase.getShowcaseSquads('fixture-edition', { includeVotes: false });
  assert.deepEqual(teams.map((team) => team.name), ['Presenter']);
  assert.equal(queries.includes('community_votes'), false);
  await assert.rejects(showcase.getShowcaseSquads('fixture-edition'), /Unable to load showcase votes/);
});
