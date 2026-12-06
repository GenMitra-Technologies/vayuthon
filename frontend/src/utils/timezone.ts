/**
 * Frontend Timezone & Date Formatting Utilities for VAYUTHON
 * 
 * Rules:
 * - Application timezone is strictly 'Asia/Kolkata' (IST, UTC+05:30).
 * - `event_date` is a pure calendar date (YYYY-MM-DD).
 * - Start/end times and deadlines are displayed in IST with explicit 'IST' label.
 */

export const APP_TIMEZONE = 'Asia/Kolkata';

/**
 * Format pure calendar date string (YYYY-MM-DD) into user-facing IST display string
 * e.g. "2026-12-19" -> "19 December 2026"
 */
export function formatCalendarDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'To be announced';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return dateStr;

  const d = new Date(`${dateStr}T12:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

/**
 * Format pure calendar date string (YYYY-MM-DD) into user-facing short IST display string
 * e.g. "2026-12-19" -> "19 Dec 2026"
 */
export function formatCalendarDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return 'To be announced';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return dateStr;

  const d = new Date(`${dateStr}T12:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Format a Date or ISO string in Asia/Kolkata (IST)
 * e.g. "2026-12-19T03:30:00Z" -> "19 Dec 2026, 09:00 AM IST"
 */
export function formatDateTimeIST(
  dateInput: string | Date | null | undefined,
  options?: { monthFormat?: 'short' | 'long'; includeSeconds?: boolean }
): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return null;

  const monthFormat = options?.monthFormat || 'short';
  const dateFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: 'numeric',
    month: monthFormat,
    year: 'numeric',
  }).format(d);

  const timeFmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    second: options?.includeSeconds ? '2-digit' : undefined,
    hour12: true,
  }).format(d);

  return `${dateFmt}, ${timeFmt} IST`;
}

/**
 * Format event start and end time range.
 * If timeStatus is 'tba' or either instant is missing, returns "To be announced".
 */
export function formatStartEndTimeDisplay(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  timeStatus: string | null | undefined
): string {
  if (timeStatus !== 'confirmed' || !startAt || !endAt) {
    return 'To be announced';
  }
  const startFmt = formatDateTimeIST(startAt);
  const endFmt = formatDateTimeIST(endAt);
  if (!startFmt || !endFmt) {
    return 'To be announced';
  }
  return `${startFmt} – ${endFmt}`;
}
