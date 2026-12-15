import test from 'node:test';
import assert from 'node:assert/strict';
import { readPublicInspiration, readPublicProjection } from '../src/services/public-inspiration-cache.ts';

test('reuses public cards on warm requests, isolates origins and editions, and never caches failures', async t => {
  const entries = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    default: {
      async match(key) { return entries.get(key)?.clone(); },
      async put(key, response) { entries.set(key, response.clone()); },
    },
  }});
  t.after(() => previous ? Object.defineProperty(globalThis, 'caches', previous) : delete globalThis.caches);
  const deferred = [];
  let loads = 0;
  const cards = [{ sparkNumber: 1, name: 'A public card', description: 'Public text' }];
  const load = async () => { loads++; return cards; };
  const defer = promise => deferred.push(promise);
  const origin = 'https://api.example.test';
  const failedEdition = 'failed-fixture';
  await assert.rejects(readPublicInspiration(origin, failedEdition, async () => { throw new Error('fixture failure'); }, defer));
  assert.equal(entries.size, 0);
  await readPublicInspiration(origin, '2026', load, defer);
  await Promise.all(deferred);
  const burst = await Promise.all(Array.from({ length: 40 }, () => readPublicInspiration(origin, '2026', load, defer)));
  assert.deepEqual(burst, Array.from({ length: 40 }, () => cards));
  assert.equal(loads, 1);
  assert.equal([...entries.values()][0].headers.get('cache-control'), 'public, max-age=60');
  await readPublicInspiration('https://staging.example.test', '2026', load, defer);
  await readPublicInspiration(origin, '2027', load, defer);
  assert.equal(loads, 3);
  await readPublicInspiration(origin, '2026', load);
  assert.equal(loads, 4);
});

test('stream metadata uses its own short cache without altering full configuration', async t => {
  const entries = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    default: {
      async match(key) { return entries.get(key)?.clone(); },
      async put(key, response) { entries.set(key, response.clone()); },
    },
  }});
  t.after(() => previous ? Object.defineProperty(globalThis, 'caches', previous) : delete globalThis.caches);
  const origin = 'https://api.example.test/api/config/stream';
  const deferred = [];
  const defer = p => deferred.push(p);
  const expected = { live_stream_url: 'a-public-stream', live_stream_status: 'live' };
  let reads = 0;
  const load = async () => { reads++; return expected; };
  await assert.rejects(readPublicProjection(origin, '2026', 'stream', 15, async () => { throw Error('offline'); }, defer));
  assert.equal(entries.size, 0);
  await readPublicProjection(origin, '2026', 'stream', 15, load, defer);
  await Promise.all(deferred);
  const burst = await Promise.all(Array.from({ length: 40 }, () => readPublicProjection(origin, '2026', 'stream', 15, load, defer)));
  assert.ok(burst.every(row => row.live_stream_status === 'live'));
  assert.equal(reads, 1);
  assert.equal([...entries.values()][0].headers.get('Cache-Control'), 'public, max-age=15');
  await readPublicInspiration(origin, '2026', async () => [], defer);
  assert.equal(entries.size, 2);
});
