import test from 'node:test';
import assert from 'node:assert/strict';
import { ReferralsService } from '../src/services/database/referrals.ts';

const cutoff = '2026-11-10T00:00:00.000Z';
const target = 'SQUAD1001';
function fixture({ failLater = false, unavailableSettings = false, disabled = false } = {}) {
  const optIns = Array.from({ length: 1001 }, (_, i) => ({
    id: 'fixture-' + String(i).padStart(5, '0'),
    team_name: i === 1000 ? 'Fixture Top Squad' : 'Fixture Squad ' + i,
    referral_code: i === 1000 ? target : 'OTHER' + i,
    status: 'confirmed',
    payments: i === 0 ? [{ status: 'refunded' }] : [{ status: 'success' }],
    show_in_top_referrers: true,
  }));
  const credited = [{ id: 'fixture-referred', referred_by_code: target,
    payments: [{ status: 'success', amount: 499, verified_at: '2026-11-09T00:00:00.000Z' }], referral_exclusions: [] }];
  let qualificationBatches = 0;
  const client = { from(table) {
    assert.equal(table, 'teams');
    let codes, wantsCount;
    const query = {
      select: (_columns, options) => { wantsCount = options?.count === 'exact'; return query; },
      eq: () => query, not: () => query, order: () => query,
      in: (field, values) => { if (field === 'referred_by_code') codes = values; return query; },
      range: async (from, to) => {
        if (!codes && failLater && from) return { data: null, error: { message: 'Fixture page unavailable' } };
        if (codes) qualificationBatches++;
        const all = codes ? credited.filter(r => codes.includes(r.referred_by_code)) : optIns;
        return { data: all.slice(from, to + 1), count: wantsCount ? all.length : null, error: null };
      },
      then: resolve => Promise.resolve({ data: optIns.slice(0, 1000), error: null }).then(resolve),
    };
    return query;
  } };
  const service = new ReferralsService({ isLive: true, client, assertCanExecute() {} }, {
    getEventConfig: async () => {
      if (unavailableSettings) throw new Error('Settings offline');
      return { public_top_referring_squads_enabled: !disabled, referrals_top_squad_threshold: 1, referrals_contest_end_at: cutoff };
    },
    isSquadRegisteredAndPaid: async team => team.payments.some(payment => payment.status === 'success'),
    getQualifiedReferrals: async code => code === target ? credited : [],
  });
  return { service, qualificationBatches: () => qualificationBatches };
}

test('public recognition sees the opted-in referrer after the first 1,000 rows', async () => {
  const { service, qualificationBatches } = fixture();
  assert.deepEqual((await service.getTopReferringSquads('fixture')).squads, [{ teamName: 'Fixture Top Squad', paidCount: 1 }]);
  assert.ok(qualificationBatches() <= 11);
});

test('verified disabled recognition stays disabled but unreadable settings or rows fail', async () => {
  assert.equal((await fixture({ disabled: true }).service.getTopReferringSquads('fixture')).enabled, false);
  await assert.rejects(fixture({ unavailableSettings: true }).service.getTopReferringSquads('fixture'), /Unable to verify public squad recognition/);
  await assert.rejects(fixture({ failLater: true }).service.getTopReferringSquads('fixture'), /public referring squads/);
});
