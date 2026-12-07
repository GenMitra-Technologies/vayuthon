import test from 'node:test';
import assert from 'node:assert/strict';
import { AwardsService } from '../src/services/database/awards.ts';

const participant = {
  id: 'fixture-builder', email: 'builder@example.test', verification_status: 'verified', confirmation_status: 'confirmed',
  college_id: 'fixture-campus', created_at: '2026-12-06T00:00:00Z',
  teams: { solution_medium: 'hardware' },
};
const id = i => 'e0000000-0000-0000-0000-' + String(i).padStart(12, '0');
function fixture({ error = null, count, large = false, failLater = false } = {}) {
  const rows = large ? Array.from({ length: 1001 }, (_, i) => ({ ...participant, id: id(i) })) : [participant];
  const reported = count ?? rows.length;

  const client = { from(table) {
    assert.equal(table, 'participants');
    let fields, options, cursor;
    const query = {
      select(value, opts) { fields = value; options = opts; return query; },
      eq(key, value) { assert.deepEqual([key, value], ['edition_slug', '2026']); return query; },
      order: () => query,
      gt: (key, value) => { assert.equal(key, 'id'); cursor = value; return query; },
      limit: async size => failLater && cursor
        ? { data: null, error: {} }
        : { data: rows.filter(row => !cursor || row.id > cursor).slice(0, size), error: null },
      then: resolve => Promise.resolve(
        error || !fields.includes('teams!participants_team_id_fkey(solution_medium)') || !fields.includes('created_at')
          ? { data: null, error: error || { message: 'Fixture schema rejects direct project medium' }, count: null }
          : { data: rows.slice(0, 1000), error: null, count: options?.count === 'exact' ? reported : null }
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

test('award recommendations count all builders beyond the response cap or stop on a failed later page', async () => {
  const awards = await fixture({ large: true }).calculateAutoAwards();
  assert.equal(awards.find(row => row.categoryId === 'most-hardware-teams').metricValue, '1001 hardware builders');
  await assert.rejects(fixture({ large: true, failLater: true }).calculateAutoAwards(), /Unable to verify .*award participants/);
});
