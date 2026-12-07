import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegeLeaderboardService } from '../src/services/database/college-leaderboard.ts';

const id = i => 'd0000000-0000-0000-0000-' + String(i).padStart(12, '0');
function fixture(failLater = false) {
  const colleges = Array.from({ length: 201 }, (_, i) => ({
    id: id(i), name: 'Campus ' + String(i).padStart(3, '0'), status: 'approved', student_strength: 100,
  }));
  const participants = [{
    id: id(1), college_id: id(200), verification_status: 'verified', created_at: '2026-12-06T00:00:00Z',
  }];
  const client = { from(table) {
    let after;
    const query = {
      select: () => query,
      eq: (key, value) => {
        assert.deepEqual([key, value], table === 'colleges' ? ['status', 'approved'] : ['edition_slug', '2026']);
        return query;
      },
      order: () => query,
      gt: (_key, value) => { after = value; return query; },
      limit: async () => ({ data: after ? [] : participants, error: null }),
      range: async (start, end) => table === 'colleges' && failLater && start > 0
        ? { data: null, error: {} }
        : { data: colleges.slice(start, end + 1), error: null },
    };
    return query;
  } };
  return new CollegeLeaderboardService({ assertCanExecute() {}, isLive: true, client }, {
    getColleges: async () => colleges.slice(0, 200),
    collegeEligibleParticipants: async rows => rows,
    getLeaderboardConfig: async () => ({ sizeThreshold: 2000, minVerifiedToAppear: 1, pointsPerVerifiedParticipant: 1 }),
    getPartnerWallColleges: async () => [],
    getLatestSnapshotRows: async () => [],
  });
}

test('leaderboard includes approved institutions after the directory browse limit', async () => {
  const result = await fixture().getLeaderboardRankings({ isAdmin: true });
  assert.deepEqual(result.rankings.map(row => row.college_id), [id(200)]);
});

test('an unreadable later campus page is not published as complete', async () => {
  await assert.rejects(fixture(true).getLeaderboardRankings({ isAdmin: true }), /Unable to load approved colleges/);
});
