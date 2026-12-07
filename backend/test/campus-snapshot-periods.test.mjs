import test from 'node:test';
import assert from 'node:assert/strict';
import { CollegeLeaderboardService } from '../src/services/database/college-leaderboard.ts';
import { mockStorage } from '../src/services/database/mock-storage.ts';

const baseline = [
  { edition_slug: '2026', scope: 'overall', snapshot_date: '2026-12-07', snapshot_type: 'manual', ranked_rows: [{ college_id: 'manual-fixture' }] },
  { edition_slug: '2026', scope: 'overall', snapshot_date: '2026-12-06', snapshot_type: 'daily', ranked_rows: [{ college_id: 'daily-fixture' }] },
  { edition_slug: '2026', scope: 'overall', snapshot_date: '2026-12-01', snapshot_type: 'weekly', ranked_rows: [{ college_id: 'weekly-fixture' }] },
];
const expected = async service => {
  assert.deepEqual(await service.getLatestSnapshotRows('daily', 'overall'), baseline[1].ranked_rows);
  assert.deepEqual(await service.getLatestSnapshotRows('weekly', 'overall'), baseline[2].ranked_rows);
};
test('the running snapshot lookups distinguish daily from weekly and manual', async () => {
  const client = { from(table) {
    assert.equal(table, 'leaderboard_snapshot_periods');
    const filters = {};
    const query = {
      select: () => query,
      eq: (key, value) => { filters[key] = value; return query; },
      order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: baseline.find(row => Object.entries(filters).every(([k,v]) => row[k] === v)) ?? null, error: null }),
    };
    return query;
  } };
  await expected(new CollegeLeaderboardService({ assertCanExecute(){}, isLive:true, client }, {}));
});

test('the local snapshot lookups distinguish daily from weekly and manual', async () => {
  const saved = mockStorage.leaderboardSnapshots;
  mockStorage.leaderboardSnapshots = baseline;
  try {
    await expected(new CollegeLeaderboardService({ assertCanExecute(){}, isLive:false, client:null }, {}));
  } finally { mockStorage.leaderboardSnapshots = saved; }
});

test('legacy databases fall back by snapshot period only for a missing archive', async () => {
  const calls = [];
  const client = { from(table) {
    calls.push(table);
    const filters = {};
    const query = {
      select: () => query,
      eq: (key, value) => { filters[key] = value; return query; },
      order: () => query, limit: () => query,
      maybeSingle: async () => table === 'leaderboard_snapshot_periods'
        ? { data: null, error: { code: 'PGRST205' } }
        : { data: baseline.find(row => Object.entries(filters).every(([k,v]) => row[k] === v)) ?? null, error: null },
    };
    return query;
  } };
  await expected(new CollegeLeaderboardService({ assertCanExecute(){}, isLive:true, client }, {}));
  assert.deepEqual(calls, ['leaderboard_snapshot_periods', 'leaderboard_snapshots', 'leaderboard_snapshot_periods', 'leaderboard_snapshots']);
});

test('an unavailable history query cannot silently appear as new rankings', async () => {
  const client = { from(table) {
    assert.equal(table, 'leaderboard_snapshot_periods');
    const query = { select: () => query, eq: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: null, error: { code: '57014' } }),
    };
    return query;
  } };
  await assert.rejects(new CollegeLeaderboardService({ assertCanExecute(){}, isLive:true, client }, {}).getLatestSnapshotRows('daily', 'overall'),
    /Unable to load college leaderboard history/);
});
