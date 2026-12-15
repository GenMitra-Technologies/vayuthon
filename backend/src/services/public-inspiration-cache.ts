type PublicInspiration = { sparkNumber: number; name: string; description: string };

// Only use this for explicitly projected public content. Never cache the full
// config, including capacity, cutoffs, or payment settings.
export async function readPublicProjection<T>(
  requestUrl: string,
  edition: string,
  namespace: 'inspiration' | 'stream',
  ttlSeconds: number,
  load: () => Promise<T>,
  defer?: (work: Promise<unknown>) => void,
): Promise<T> {
  const cache = typeof caches === 'undefined' ? undefined : (caches as CacheStorage & { default?: Cache }).default;
  if (!cache || !defer) return load();
  const key = new URL('/__public-' + namespace + '-cache/v1', requestUrl);
  key.searchParams.set('edition', edition);
  try {
    const hit = await cache.match(key.toString());
    if (hit) return await hit.json<T>();
  } catch {
    // Fall back to the source if the edge cache is unavailable.
  }
  const content = await load();
  try {
    defer(cache.put(key.toString(), Response.json(content, {
      headers: { 'Cache-Control': `public, max-age=${ttlSeconds}` },
    })).catch(() => {}));
  } catch {
    // Failure to schedule a cache write should not block a valid response.
  }
  return content;
}

export function readPublicInspiration(
  requestUrl: string,
  edition: string,
  load: () => Promise<PublicInspiration[]>,
  defer?: (work: Promise<unknown>) => void,
) {
  return readPublicProjection(requestUrl, edition, 'inspiration', 60, load, defer);
}
