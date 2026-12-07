import test from 'node:test';
import assert from 'node:assert/strict';
import { ShowcaseService } from '../src/services/database/showcase.ts';

const edition = 'fixture-edition';
const id = index => 'a0000000-0000-0000-0000-' + String(index).padStart(12, '0');
function fixture({ voteCount = 1001, teamCount = 1, failTable, malformedVote = false, repeatPage = false } = {}) {
  const team = index => ({ id: id(index), team_name: 'Fixture Squad ' + index, status: 'confirmed', submissions: [] });
  const rows = {
    teams: Array.from({ length: teamCount }, (_, i) => team(i)),
    community_votes: Array.from({ length: voteCount }, (_, i) => ({
      id: id(i), squad_id: malformedVote && i === 1 ? null : id(0),
    })),
  };
  return new ShowcaseService({ client: { from: table => {
    let after;
    const builder = {
      select: columns => {
        if (table === 'community_votes') assert.equal(columns, 'id, squad_id');
        return builder;
      },
      in: (column, values) => {
        assert.deepEqual([table, column, values], ['teams', 'status', ['confirmed', 'checked_in']]);
        return builder;
      },
      order: (column, options) => {
        assert.deepEqual([column, options], ['id', { ascending: true }]);
        return builder;
      },
      eq: (column, value) => { assert.deepEqual([column, value], ['edition_slug', edition]); return builder; },
      gt: (column, value) => { assert.equal(column, 'id'); after = value; return builder; },
      limit: async max => failTable === table && after !== undefined
        ? { data: null, error: { message: 'Fixture page unavailable' } }
        : { data: rows[table].filter(row => after === undefined || repeatPage || row.id > after).slice(0, Math.min(max, 1000)), error: null },
    };
    return builder;
  } } }, {});
}

test('showcase tally covers all edition votes and projects beyond the row cap', async () => {
  const squads = await fixture({ teamCount: 1001 }).getShowcaseSquads(edition);
  assert.equal(squads.length, 1001);
  assert.equal(squads[0].votes, 1001);
  assert.equal(squads[1000].votes, 0);
});

test('a verified empty tally still reports zero', async () => {
  const [squad] = await fixture({ voteCount: 0 }).getShowcaseSquads(edition);
  assert.equal(squad.votes, 0);
});

test('an unavailable later vote page does not return a partial or zero tally', async () => {
  await assert.rejects(fixture({ failTable: 'community_votes' }).getShowcaseSquads(edition), /Unable to load showcase votes/);
});

test('an unavailable later projects page does not return a partial gallery', async () => {
  await assert.rejects(fixture({ teamCount: 1001, failTable: 'teams' }).getShowcaseSquads(edition), /Unable to load showcase projects/);
});

test('a missing squad reference or nonadvancing page does not produce a tally', async () => {
  await assert.rejects(fixture({ malformedVote: true }).getShowcaseSquads(edition), /Unable to load showcase votes/);
  await assert.rejects(fixture({ repeatPage: true }).getShowcaseSquads(edition), /Unable to load showcase projects/);
});
