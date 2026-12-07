import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegeLeaderboardService } from '../src/services/database/college-leaderboard.ts';

function fixture(reply) {
  const client = { from(table) {
    assert.equal(table, 'colleges');
    const query = { select: () => query, eq: () => query, maybeSingle: async () => reply };
    return query;
  } };
  return new CollegeLeaderboardService({ client, isLive: true, assertCanExecute() {} }, {});
}

test('a verified absent campus is distinguishable from an unavailable profile lookup', async () => {
  await assert.rejects(fixture({ data: null, error: null }).getLeaderboardCollegeDetail('fixture'),
    { name: 'CollegeProfileNotFoundError', message: 'College profile not found.' });
  await assert.rejects(fixture({ data: null, error: {} }).getLeaderboardCollegeDetail('fixture'),
    { name: 'Error', message: 'Unable to load college profile.' });
});
