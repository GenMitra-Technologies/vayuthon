import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from '../src/services/supabase.ts';
import { contentRouter } from '../src/routes/content.ts';

const env = { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'fixture-edition' };

test('the live schedule distinguishes an unavailable feed from a verified empty response', async t => {
  let ready = false;
  t.mock.method(DatabaseService.prototype, 'getSchedule', async (edition, all, options) => {
    assert.equal(edition, 'fixture-edition');
    assert.equal(all, false);
    if (options.strict && !ready) throw new Error('Fixture unavailable');
    return options.strict ? [] : [{ title: 'Offline timetable' }];
  });
  const unavailable = await contentRouter.request('/schedule?live=1', {}, env);
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unavailable.json(), { success: false, error: 'Live schedule is temporarily unavailable.' });
  const offline = await contentRouter.request('/schedule', {}, env);
  assert.deepEqual(await offline.json(), { success: true, schedule: [{ title: 'Offline timetable' }] });
  ready = true;
  const empty = await contentRouter.request('/schedule?live=1', {}, env);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { success: true, schedule: [] });
});
