import test from 'node:test';
import assert from 'node:assert/strict';
import { ReferralsService } from '../src/services/database/referrals.ts';

function fixture({ failLater = false, truncated = false, noCount = false, duplicate = false } = {}) {
  const rows = Array.from({length: 1002}, (_, i) => ({
    id: 'fixture-' + String(duplicate && i === 900 ? 899 : i).padStart(5, '0'),
    referred_by_code: 'FIXTURE', referrer_type: 'squad',
    team_name: 'Fixture squad ' + i, public_id: 'SQ-' + i, captain_email: 'hidden@example.invalid',
    created_at: '2026-11-02T00:00:00Z',
    payments: [{ status: 'success', amount: 499 }],
    referral_exclusions: i === 1001 ? { restored_at: null } : null,
  }));
  const client = { from(table) {
    let countRequested = false;
    const query = {
      select: (_selection, options) => { countRequested = options?.count === 'exact'; return query; },
      eq: () => query, in: () => query, not: () => query, order: () => query, is: () => query,
      range: async (from, to) => failLater && from > 0 ? { data: null, error: { message: 'Fixture unavailable' } }
        : { data: rows.slice(from, truncated ? Math.min(to + 1, 300) : to + 1), count: countRequested && !noCount ? rows.length : null, error: null },
      then: resolve => Promise.resolve({ data: table === 'teams' ? rows.slice(0, 1000) : [], error: null }).then(resolve),
    };
    return query;
  } };
  return new ReferralsService({ assertCanExecute() {}, isLive: true, client }, {
    getEventConfig: async () => ({ referrals_contest_end_at: '2026-11-03T00:00:00Z' }),
    getAllAmbassadors: async () => [],
    listReferralLeaderboardSnapshots: async () => [],
  });
}

test('admin referrals count every eligible squad and keep active exclusions beyond the first page', async () => {
  const report = await fixture().getReferralsOverview('fixture');
  assert.equal(report.stats.totalPaidSquadsReferred, 1001);
  assert.equal(report.stats.totalSquadReferrals, 1001);
  assert.equal(report.paidReferrals.length, 1001);
  assert.ok(!report.paidReferrals.some(row => row.publicId === 'SQ-1001'));
  assert.deepEqual(report.paidReferrals[0], {
    id: 'fixture-00000', publicId: 'SQ-0', teamName: 'Fixture squad 0',
    referrerType: 'squad', referralCode: 'FIXTURE', paidAt: '2026-11-02T00:00:00Z',
  });
});

test('an unreadable or incomplete later referral page is not reported as a verified total', async () => {
  await assert.rejects(fixture({ failLater: true }).getReferralsOverview('fixture'), /referral overview squads/);
  await assert.rejects(fixture({ truncated: true }).getReferralsOverview('fixture'), /referral overview squads/);
  await assert.rejects(fixture({ noCount: true }).getReferralsOverview('fixture'), /referral overview squads/);
  await assert.rejects(fixture({ duplicate: true }).getReferralsOverview('fixture'), /referral overview squads/);
});
