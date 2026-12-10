export type ShowcaseWorkspaceProps = { apiBase: string; token: string };

export class ShowcaseHttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function showcaseRequest<T>(
  { apiBase, token }: ShowcaseWorkspaceProps,
  path: string,
  { signal, body }: { signal?: AbortSignal; body?: object } = {},
): Promise<T> {
  const response = await fetch(apiBase + path, {
    signal,
    cache: 'no-store',
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.success === false) {
    throw new ShowcaseHttpError(response.status, typeof data?.error === 'string' ? data.error : 'The showcase workspace is temporarily unavailable.');
  }
  return data as T;
}

export const modeNames = { live: 'Live Only', combined: 'Combined Presentation', showcase: 'Showcase Only' } as const;

export function labelize(value?: string | null) {
  if (!value) return 'Not provided';
  return value.replace(/[_-]/g, ' ').replace(/\b[a-z]/g, character => character.toUpperCase());
}

export function dateLabel(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not provided';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(new Date(value)) + ' IST';
}

export function formDate(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Date(Date.parse(value) + 330 * 60_000).toISOString().slice(0, 16);
}

export function isoDate(value: string) {
  const instant = Date.parse(value + ':00+05:30');
  return value && Number.isFinite(instant) ? new Date(instant).toISOString() : undefined;
}

export function moneyLabel(value?: number | null, currency = 'INR') {
  if (value == null || !Number.isFinite(value)) return 'Not provided';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(value);
}
