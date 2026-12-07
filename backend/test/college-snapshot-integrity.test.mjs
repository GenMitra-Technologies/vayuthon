import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegeLeaderboardService } from '../src/services/database/college-leaderboard.ts';

function fixture({ readFail = false, saveFail = false } = {}) {
  const writes = [];
  const service = new CollegeLeaderboardService({
    assertCanExecute() {}, isLive: true, client: { from(table) {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        gt: () => query,
        range: async () => ({ data: [], error: null }),
        limit: async () => ({ data: readFail ? null : [], error: readFail ? {} : null }),
        then: resolve => Promise.resolve({ data: readFail ? null : [], error: readFail ? {} : null }).then(resolve),
        upsert: async (payload, options) => {
          assert.equal(table, 'leaderboard_snapshots');
          writes.push({ payload, options });
          return { error: saveFail ? {} : null };
        },
      };
      return query;
    } },
  }, {
    getLeaderboardConfig: async () => ({ editionSlug: '2026' }),
    collegeEligibleParticipants: async rows => rows,
  });
  return { service, writes };
}

test('an unavailable source does not overwrite college snapshots', async () => {
  const { service, writes } = fixture({ readFail: true });
  await assert.rejects(service.createLeaderboardSnapshot('manual'), /Unable to load .*participants/);
  assert.deepEqual(writes, []);
});

test('a snapshot storage failure is not returned as success', async () => {
  const { service, writes } = fixture({ saveFail: true });
  await assert.rejects(service.createLeaderboardSnapshot('manual'), /Unable to save college leaderboard snapshots/);
  assert.equal(writes.length, 1);
});

test('all five scopes are written in one database operation', async () => {
  const { service, writes } = fixture();
  const saved = await service.createLeaderboardSnapshot('manual');
  assert.equal(saved.success, true);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].payload.map(row => row.scope), ['overall', 'large', 'small', 'per_capita', 'rising']);
  assert.ok(writes[0].payload.every(row => row.snapshot_type === 'manual' && row.edition_slug === '2026'));
  assert.equal(writes[0].options.onConflict, 'edition_slug,snapshot_date,scope');
});

test('an unavailable college leaderboard configuration is not reported as defaults', async () => {
  const service = new CollegeLeaderboardService({
    assertCanExecute() {}, isLive: true, client: { from(table) {
      assert.equal(table, 'leaderboard_config');
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: null, error: {} }),
      };
      return query;
    } },
  }, {});
  await assert.rejects(service.getLeaderboardConfig(), /Unable to load college leaderboard configuration/);
});
