import test from 'node:test';
import assert from 'node:assert/strict';
import { JudgingService } from '../src/services/database/judging.ts';
import { contentRouter } from '../src/routes/content.ts';
import { DatabaseService } from '../src/services/supabase.ts';

function fixture(failed, { publishedLock = false } = {}) {
  return new JudgingService({
    isLive: true, assertCanExecute() {},
    client: { from: table => {
      const data = table === failed ? null : table === 'podium_locks' ? (publishedLock ? { ranking_data: [], prize_mappings: [] } : null) : [];
      const result = { data, error: table === failed ? {} : null };
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        maybeSingle: async () => result, then: resolve => Promise.resolve(result).then(resolve),
      };
      return query;
    } },
  }, {
    getEventConfig: async () => ({ status: 'RESULTS_PUBLISHED' }),
    getGlobalLeaderboard: async () => ({
      leaderboard: [], top5Preview: [], audienceChoiceRankings: [], readinessForPodiumLock: { isReady: false, blockers: ['Fixture'] },
    }),
  });
}

test('an unavailable podium lock or prize list is not an unlocked or empty results report', async () => {
  for (const table of ['podium_locks', 'prizes']) {
    await assert.rejects(fixture(table).getGlobalTop3('fixture-edition'), /Unable to load .*podium|Unable to load .*prize/i);
    await assert.rejects(fixture(table, { publishedLock: true }).getPublicOfficialResults('fixture-edition'), /Unable to load .*podium|Unable to load .*prize/i);
  }
  assert.equal((await fixture().getGlobalTop3('fixture-edition')).isLocked, false);
  const pending = await fixture().getPublicOfficialResults('fixture-edition');
  assert.equal(pending.isPublished, true);
  assert.deepEqual(pending.winners, []);
  assert.match(pending.message, /podium lock record is pending/);
});

test('a public results outage is a retryable response, not a cacheable empty report', async (t) => {
  t.mock.method(DatabaseService.prototype, 'getPublicOfficialResults', async () => {
    throw new Error('Fixture upstream read failed.');
  });
  const response = await contentRouter.request('/results', {}, {
    USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'fixture-edition',
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    success: false, error: 'Official results are temporarily unavailable. Please try again.',
  });
});
