import test from 'node:test';
import assert from 'node:assert/strict';
import { AwardsService } from '../src/services/database/awards.ts';

const participant = {
  id: 'fixture-builder', email: 'builder@example.test', verification_status: 'verified', confirmation_status: 'confirmed',
  college_id: 'fixture-campus', created_at: '2026-12-06T00:00:00Z',
  teams: { solution_medium: 'hardware' },
};
function fixture({ error = null, count = 1 } = {}) {
  const client = { from(table) {
    assert.equal(table, 'participants');
    let fields, options;
    const query = {
      select(value, opts) { fields = value; options = opts; return query; },
      eq(key, value) { assert.deepEqual([key, value], ['edition_slug', '2026']); return query; },
      then: resolve => Promise.resolve(
        error || !fields.includes('teams!participants_team_id_fkey(solution_medium)') || !fields.includes('created_at')
          ? { data: null, error: error || { message: 'Fixture schema rejects direct project medium' }, count: null }
          : { data: [participant], error: null, count: options?.count === 'exact' ? count : null }
      ).then(resolve),
    };
    return query;
  } };
  return new AwardsService({ assertCanExecute() {}, isLive: true, client }, {
    getColleges: async () => [
      { id: 'fixture-campus', name: 'Fixture Campus', status: 'approved', student_strength: 100 },
      { id: 'assigned-campus', name: 'Assigned Campus', status: 'approved', student_strength: 100 },
    ],
    getLeaderboardConfig: async () => ({ sizeThreshold: 2000, minVerifiedToAppear: 1, pointsPerVerifiedParticipant: 1 }),
    collegeEligibleParticipants: async rows => rows,
    getAwards: async () => [{ id: 'fixture-award', collegeId: 'assigned-campus', categoryId: 'fixture-category', categoryName: 'Fixture Citation' }],
  });
}

test('auto-award recommendations read project medium from the team and use verified timestamps', async () => {
  const awards = await fixture().calculateAutoAwards();
  const hardware = awards.find(row => row.categoryId === 'most-hardware-teams');
  assert.equal(hardware.leadingCollegeId, 'fixture-campus');
  assert.equal(hardware.metricValue, '1 hardware builders');
});

test('auto awards and award coverage stop on failed or incomplete participant input', async () => {
  await assert.rejects(fixture({ error: {} }).calculateAutoAwards(), /Unable to verify .*award participants/);
  await assert.rejects(fixture({ count: 2 }).getAwardsCoverage(), /Unable to verify .*award participants/);
});

test('award coverage recognizes an existing assignment even without a calculated lead', async () => {
  const result = await fixture().getAwardsCoverage();
  const assigned = result.coveredColleges.find(row => row.college.id === 'assigned-campus');
  assert.deepEqual(assigned?.reasons, ['Award: Fixture Citation']);
  assert.ok(!result.uncoveredColleges.some(row => row.id === 'assigned-campus'));
});
