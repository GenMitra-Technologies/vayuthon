import test from 'node:test';
import assert from 'node:assert/strict';
import { ReferralsService } from '../src/services/database/referrals.ts';

const when = '2026-11-04T00:00:00.000Z';
const winners = [{ ambassadorId: 'synthetic-student', rank: 1, paidCount: 3, displayName: 'Fixture Student' }];
const students = { category: 'student_ambassador', taken_at: when, ranked_rows: winners };
const influencers = { category: 'influencer', taken_at: when, ranked_rows: [] };

function fixture({ snapshots = [], unavailable = false, configFailure = false } = {}) {
  const client = { from(table) {
    let category;
    const query = {
      select: () => query,
      eq: (key, value) => {
        if (key === 'category') category = value;
        if (key === 'edition_slug') assert.equal(value, 'fixture');
        return query;
      },
      in: () => query,
      order: () => query, range: async () => ({ data: [], count: 0, error: null }),
      limit: () => query,
      maybeSingle: async () => unavailable
        ? { data: null, error: {} } : { data: snapshots.find(s => s.category === category) ?? null, error: null },
      then: resolve => Promise.resolve(unavailable ? { data: null, error: {} } : { data: snapshots, error: null }).then(resolve),
    };
    assert.ok(['ambassadors','referral_leaderboard_snapshots'].includes(table));
    return query;
  } };
  return new ReferralsService({ assertCanExecute() {}, client, isLive: true }, {
    getEventConfig: async () => {
      if (configFailure) throw new Error('Fixture settings unavailable');
      return { referrals_contest_end_at: '2026-11-01T00:00:00.000Z' };
    },
  });
}

test('a verified matching freeze pair sets final standings, including an empty category', async () => {
  const board = await fixture({ snapshots: [students, influencers] }).getAmbassadorLeaderboard('fixture');
  assert.equal(board.finalized, true);
  assert.equal(board.studentAmbassadors[0].name, 'Fixture Student');
  assert.deepEqual(board.influencers, []);
});

test('only a verified absence of both snapshots can return provisional post-cutoff standings', async () => {
  assert.equal((await fixture().getAmbassadorLeaderboard('fixture')).finalized, false);
  for (const input of [{ unavailable: true }, { snapshots: [students] }, { snapshots: [students, { ...influencers, taken_at: '2026-11-03T00:00:00Z' }] }, { snapshots: [students, influencers, { ...students }] }]) {
    await assert.rejects(fixture(input).getAmbassadorLeaderboard('fixture'), /Unable to verify frozen ambassador standings/);
  }
});

test('an unavailable cutoff is never interpreted as an unrestricted contest', async () => {
  await assert.rejects(fixture({ configFailure: true }).getAmbassadorLeaderboard('fixture'), /Unable to verify the ambassador contest cutoff/);
});

test('admin view reports a missing final pair rather than celebrating one category', async () => {
  const db = {
    getEventConfig: async () => ({ referrals_contest_end_at: '2026-11-01T00:00:00.000Z' }),
    getAllAmbassadors: async () => [],
    listReferralLeaderboardSnapshots: async () => [students],
  };
  const board = await new ReferralsService({ assertCanExecute(){}, client:null, isLive:false }, db).getReferralsOverview('fixture');
  assert.equal(board.hasFinalSnapshot, false);
  assert.equal(board.needsFinalSnapshot, true);
});

test('an unconfirmed live freeze write does not report success', async () => {
  const service = new ReferralsService({
    assertCanExecute(){}, isLive:true,
    client: { from: () => ({ insert: () => ({ select: async () => ({ data: [students], error: null }) }) }) },
  }, {
    getAmbassadorLeaderboard: async () => ({ studentAmbassadors: [], influencers: [] }),
  });
  await assert.rejects(service.freezeAmbassadorStandings('fixture', 'fixture-staff'), /Unable to confirm the ambassador standings freeze/);
});
