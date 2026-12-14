import test from 'node:test';
import assert from 'node:assert/strict';
import { readDashboardAnnouncements } from '../src/utils/dashboard-announcements.ts';

test('shares overlapping announcement reads only within the same API and session', async t => {
  const calls = [];
  const gates = [];
  t.mock.method(globalThis, 'fetch', (url, options) => {
    calls.push([url, options.headers.Authorization]);
    return new Promise(resolve => gates.push(() => resolve(Response.json({ announcements: [] }))));
  });
  const base = 'https://api.example.test';
  const first = readDashboardAnnouncements(base, 'session-a');
  const same = readDashboardAnnouncements(base + '/', 'session-a');
  const other = readDashboardAnnouncements(base, 'session-b');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(x => x[1]), ['Bearer session-a', 'Bearer session-b']);
  gates.forEach(resolve => resolve());
  for (const result of await Promise.all([first, same, other])) {
    assert.deepEqual(await result.json(), { announcements: [] });
  }
  const fresh = readDashboardAnnouncements(base, 'session-a');
  assert.equal(calls.length, 3);
  gates.at(-1)();
  await fresh;
});
