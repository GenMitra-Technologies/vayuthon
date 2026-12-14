type PublicInspiration = { sparkNumber: number; name: string; description: string };

const ttlSeconds = 60;

// Cache only the already-public, projected inspiration cards. Never put the
// config response (capacity, pricing, cutoffs or payment settings) in this cache.
export async function readPublicInspiration(
  requestUrl: string,
  edition: string,
  load: () => Promise<PublicInspiration[]>,
  defer?: (work: Promise<unknown>) => void,
): Promise<PublicInspiration[]> {
  const cache = typeof caches === 'undefined' ? undefined : (caches as CacheStorage & { default?: Cache }).default;
  if (!cache || !defer) return load();
  const key = new URL('/__public-inspiration-cache/v1', requestUrl);
  key.searchParams.set('edition', edition);
  try {
    const hit = await cache.match(key.toString());
    if (hit) return await hit.json<PublicInspiration[]>();
  } catch {
    // The event remains available if the local edge cache is unavailable.
  }
  const cards = await load();
  defer(cache.put(key.toString(), Response.json(cards, {
    headers: { 'Cache-Control': `public, max-age=${ttlSeconds}` },
  })).catch(() => {}));
  return cards;
}
