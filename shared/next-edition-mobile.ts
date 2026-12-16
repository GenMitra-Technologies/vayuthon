/** Accept local Indian mobile format or a number with an explicit country code. */
export function normalizeNextEditionMobile(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32) return null;
  const compact = value.trim().replace(/[ ().-]/g, '');
  if (/^[6-9][0-9]{9}$/.test(compact)) return '+91' + compact;
  return /^[+][1-9][0-9]{7,14}$/.test(compact) ? compact : null;
}
