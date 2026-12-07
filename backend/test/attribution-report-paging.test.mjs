import test from 'node:test';
import assert from 'node:assert/strict';
import { AnalyticsService } from '../src/services/database/analytics.ts';

function fixture({ failTable, failLater = false } = {}) {
  const edition = 'fixture-event';
  const rows = {
    teams: Array.from({ length: 1101 }, (_, i) => ({
      id: String(i).padStart(5, '0'), status: i % 2 ? 'confirmed' : 'draft', utm_source: 'fixture-source',
    })),
    analytics_pageviews: Array.from({ length: 1251 }, (_, i) => ({
      id: String(i).padStart(5, '0'), path: i % 2 ? '/live' : '/', utm_source: 'fixture-source',
    })),
  };
  return { edition, service: new AnalyticsService({
    isLive: true,
    client: { from: table => {
      let after;
      const chain = {
        select: () => chain,
        eq: (key, value) => { assert.deepEqual([key, value], ['edition_slug', edition]); return chain; },
        order: (key) => { assert.equal(key, 'id'); return chain; },
        gt: (key, value) => { assert.equal(key, 'id'); after = value; return chain; },
        limit: async max => {
          if (failTable === table && (!failLater || after)) return { data: null, error: {} };
          return { data: rows[table].filter(row => after === undefined || row.id > after).slice(0, Math.min(max, 1000)), error: null };
        },
        then: resolve => Promise.resolve(failTable === table && !failLater ? { data: null, error: {} }
          : { data: rows[table].slice(0, 1000), error: null }).then(resolve),
      };
      return chain;
    } },
  }) };
}

test('attribution counts registration and traffic rows beyond the response limit', async () => {
  const { service, edition } = fixture();
  const result = await service.getAttributionSummary(edition);
  assert.equal(result.registrations.total, 1101);
  assert.deepEqual(result.registrations.bySource['fixture-source'], { total: 1101, confirmed: 550 });
  assert.equal(result.viewers.totalViews, 1251);
  assert.equal(result.viewers.liveStreamViews, 625);
  assert.equal(result.viewers.topSources[0].views, 1251);
});

test('failed attribution pages are not presented as empty or partial reports', async () => {
  for (const options of [{ failTable: 'teams' }, { failTable: 'analytics_pageviews', failLater: true }]) {
    const { service, edition } = fixture(options);
    await assert.rejects(service.getAttributionSummary(edition), /Unable to load attribution summary/);
  }
});
