import test from 'node:test';
import assert from 'node:assert/strict';
import { AwardsService } from '../src/services/database/awards.ts';

function fixture(data, error = null) {
  const filters = [];
  const client = { from(table) {
    const query = {
      select: () => query,
      order: () => query,
      eq: (key, value) => { filters.push([table, key, value]); return query; },
      then: resolve => Promise.resolve({ data, error }).then(resolve),
    };
    return query;
  } };
  return { service: new AwardsService({ assertCanExecute() {}, isLive: true, client }, {}), filters };
}

test('award categories and awards return failures, not verified-empty lists, during an outage', async () => {
  const { service } = fixture(null, { message: 'Fixture unavailable' });
  await assert.rejects(service.getAwardCategories(), /Unable to load award categories/);
  await assert.rejects(service.getAwards(true), /Unable to load awards/);
});

test('public awards keep their published-only filter and a successful empty list stays empty', async () => {
  const { service, filters } = fixture([]);
  assert.deepEqual(await service.getAwardCategories(), []);
  assert.deepEqual(await service.getAwards(true), []);
  assert.deepEqual(filters, [['awards', 'published', true]]);
});
