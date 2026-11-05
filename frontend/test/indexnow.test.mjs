import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, submit, origin } from '../scripts/indexnow.mjs';

test('only canonical production URLs can be submitted', () => {
  assert.equal(normalizeUrl('/colleges'), `${origin}/colleges/`);
  for (const input of ['https://example.com/', 'http://localhost:4321/', '/confirm/?token=secret', '/page/#private', 'https://user@vayuthon.genmitra.com/']) assert.throws(() => normalizeUrl(input));
});
const payload = { host: new URL(origin).host, key: 'abcdefgh', keyLocation: `${origin}/abcdefgh.txt`, urlList: [`${origin}/colleges/`] };
function mock({ key = 'abcdefgh', pageStatus = 200, html, statuses = [200] } = {}) {
  const posts = [];
  const fetcher = async (url, options) => {
    if (url === payload.keyLocation) return new Response(key);
    if (options?.method === 'POST') { posts.push(JSON.parse(options.body)); return new Response('', { status: statuses.shift() ?? 200 }); }
    return new Response(html ?? `<link rel="canonical" href="${url}">`, { status: pageStatus });
  };
  return { fetcher, posts };
}
test('validates live pages before sending and handles pending verification', async () => {
  const { fetcher, posts } = mock({ statuses: [202] });
  assert.deepEqual(await submit({ payload }, fetcher), [{ count: 1, status: 202 }]);
  assert.deepEqual(posts, [payload]);
});
test('bad keys, redirects, noindex and canonical mismatch prevent notification', async () => {
  for (const settings of [{ key: 'wrong' }, { pageStatus: 301 }, { html: '<meta name="robots" content="noindex">' }, { html: '<link rel="canonical" href="https://example.com/">' }]) {
    const { fetcher, posts } = mock(settings);
    await assert.rejects(submit({ payload }, fetcher));
    assert.equal(posts.length, 0);
  }
});
test('temporary errors retry, permanent errors do not', async () => {
  const transient = mock({ statuses: [429, 503, 200] });
  await submit({ payload }, transient.fetcher, async () => {});
  assert.equal(transient.posts.length, 3);
  const permanent = mock({ statuses: [403] });
  await assert.rejects(submit({ payload }, permanent.fetcher));
  assert.equal(permanent.posts.length, 1);
});
test('deleted pages require live 404 or 410', async () => {
  const removed = mock({ pageStatus: 410 });
  await submit({ payload, deleted: true }, removed.fetcher);
  const stillLive = mock();
  await assert.rejects(submit({ payload, deleted: true }, stillLive.fetcher));
  assert.equal(stillLive.posts.length, 0);
});
