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

const rankings = { data: [{ id: 'fixture-ballot', presenting_team_id: 'fixture-team', scores: { overall: 8 }, total_score: 8 }], count: 1, error: null };
const teams = { data: [{ id: 'fixture-team', team_name: 'Fixture Team' }], count: 1, error: null };

test('a failed ballot or team read is not presented as verified published scores', async () => {
  await assert.rejects(fixture({ squad_presentation_rankings: { data: null, error: {} }, teams }).getPublishedPresentationResults('fixture'),
    /Unable to load published ballots/);
  await assert.rejects(fixture({ squad_presentation_rankings: rankings, teams: { data: null, error: {} } }).getPublishedPresentationResults('fixture'),
    /Unable to load teams/);
  const available = await fixture({ squad_presentation_rankings: rankings, teams }).getPublishedPresentationResults('fixture');
  assert.equal(available.published, true);
  assert.equal(available.results[0].finalScore, 8);
  assert.equal(available.results[0].teamName, 'Fixture Team');
  assert.deepEqual(await fixture({ squad_presentation_rankings: { data: [], count: 0, error: null }, teams }).getPublishedPresentationResults('fixture'),
    { published: true, results: [] });
});

const id = index => 'b0000000-0000-0000-0000-' + String(index).padStart(12, '0');

function cappedFixture({ failTable, inconsistent = false } = {}) {
  const ballots = [
    { id: id(1000), presenting_team_id: id(201), scores: { overall: 8 }, total_score: 8 },
    ...Array.from({ length: 999 }, (_, i) => ({ id: id(i), presenting_team_id: id(200), scores: { overall: 8 }, total_score: 8 })),
    { id: id(999), presenting_team_id: id(200), scores: { overall: 8 }, total_score: 8 },
  ];
  const rows = {
    squad_presentation_rankings: ballots,
    teams: Array.from({ length: 202 }, (_, i) => ({ id: id(i), team_name: 'Fixture Campus ' + i })),
  };
  return new PresentationsService({ isLive: true, assertCanExecute() {}, client: { from: table => {
    let cursor;
    let exact;
    const query = {
      select: (_columns, options) => { exact = options?.count; return query; },
      eq: (column, value) => { assert.deepEqual([column, value], ['edition_slug', 'fixture']); return query; },
      order: () => query,
      gt: (column, value) => { assert.equal(column, 'id'); cursor = value; return query; },
      limit: async size => failTable === table && cursor
        ? { data: null, error: {} }
        : { data: rows[table].filter(r => !cursor || r.id > cursor)
          .filter(r => !inconsistent || r.id !== id(999))
          .sort((a, b) => a.id.localeCompare(b.id)).slice(0, size), error: null },
      then: resolve => Promise.resolve({
        data: rows[table].slice(0, table === 'teams' ? 200 : 1000),
        count: exact === 'exact' ? rows[table].length : null,
        error: null,
      }).then(resolve),
    };
    return query;
  } } }, { getEventConfig: async () => ({ presentation_rankings_published: true }) });
}

test('published results count all ballots and names while preserving the existing tie order', async () => {
  const result = await cappedFixture().getPublishedPresentationResults('fixture');
  assert.deepEqual(result.results.map(row => [row.rank, row.teamId, row.teamName, row.ballotCount, row.finalScore]), [
    [1, id(201), 'Fixture Campus 201', 1, 8],
    [2, id(200), 'Fixture Campus 200', 1000, 8],
  ]);
});

test('failed or inconsistent later published ballot pages never return a partial result', async () => {
  await assert.rejects(cappedFixture({ failTable: 'squad_presentation_rankings' }).getPublishedPresentationResults('fixture'), /Unable to load published ballots/);
  await assert.rejects(cappedFixture({ inconsistent: true }).getPublishedPresentationResults('fixture'), /Unable to load published ballots/);
  await assert.rejects(cappedFixture({ failTable: 'teams' }).getPublishedPresentationResults('fixture'), /Unable to load teams/);
});
