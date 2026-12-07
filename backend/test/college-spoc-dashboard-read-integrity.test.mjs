import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegesService } from '../src/services/database/colleges.ts';

const college = { id: 'fixture-campus', name: 'Fixture Campus', status: 'approved', student_strength: 100 };
function fixture({ fail, absent = false } = {}) {
  const client = { from(table) {
    let columns = '';
    const query = {
      select: value => { columns = value; return query; },
      eq: () => query,
      order: () => query,
      maybeSingle: async () => ({ data: fail === table || absent ? null : college, error: fail === table ? {} : null }),
      range: async () => ({ data: fail === table ? null : [{
        id: 'fixture-student', name: 'Fixture Student', college_id: college.id, verification_status: 'verified',
        created_at: columns.includes('created_at') ? '2026-12-06T00:00:00Z' : undefined,
      }], error: fail === table ? {} : null }),
      then: resolve => Promise.resolve(fail === table ? { data: null, error: {} } : { data: [], error: null }).then(resolve),
    };
    return query;
  } };
  return new CollegesService({ assertCanExecute() {}, client, isLive: true }, {
    collegeEligibleParticipants: async rows => rows,
    getLeaderboardConfig: async () => ({ sizeThreshold: 2000, minVerifiedToAppear: 1, pointsPerVerifiedParticipant: 1 }),
    getColleges: async () => [college],
  });
}

test('a verified live roster records campus activity without exposing private scoring inputs', async () => {
  const dashboard = await fixture().getCollegePrivateDashboard('faculty@example.test');
  assert.equal(dashboard.metrics.verifiedParticipants, 1);
  assert.equal(dashboard.roster[0].name, 'Fixture Student');
  assert.equal(dashboard.roster[0].created_at, undefined);
  assert.deepEqual(dashboard.publishedAwards, []);
});

test('a campus lookup failure is not a verified access denial and awards failures are not an empty success', async () => {
  await assert.rejects(fixture({ absent: true }).getCollegePrivateDashboard('faculty@example.test'), { name: 'SpocCollegeNotAssignedError' });
  await assert.rejects(fixture({ fail: 'colleges' }).getCollegePrivateDashboard('faculty@example.test'), /Unable to verify your approved campus/);
  await assert.rejects(fixture({ fail: 'awards' }).getCollegePrivateDashboard('faculty@example.test'), /Unable to load published campus awards/);
});
