/**
 * Timezone and Date Utility Module for VAYUTHON V2
 * 
 * Rules:
 * 1. Supabase PostgreSQL database timezone is kept strictly at UTC.
 * 2. Application business timezone for scheduling, deadlines, and displays is 'Asia/Kolkata' (IST).
 * 3. `event_date` is a DATE type (calendar date 'YYYY-MM-DD').
 * 4. All points-in-time (`start_at`, `end_at`, deadlines) are TIMESTAMPTZ stored in UTC.
 * 5. Input without explicit timezone offset is parsed with explicit Asia/Kolkata (+05:30) offset.
 */

export const APP_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_STRING = '+05:30';

/**
 * Format pure calendar date (YYYY-MM-DD) into user-facing IST display string
 * e.g. "2026-12-19" -> "19 December 2026"
 */
export function formatCalendarDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'To be announced';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return dateStr;

  // Midday UTC prevents any edge timezone shift
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

/**
 * Format a TIMESTAMPTZ (Date or ISO string) to readable IST date & time with 'IST' suffix
 * e.g. "2026-12-19T03:30:00Z" -> "19 Dec 2026, 09:00 AM IST"
 */
export function formatDateTimeIST(
  dateInput: string | Date | null | undefined,
  options?: { includeSeconds?: boolean; monthFormat?: 'short' | 'long' }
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
 * Format event start and end time displays.
 * If time is TBA or unconfirmed, returns "To be announced".
 * If confirmed with valid instants, returns formatted IST range.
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

/**
 * Format deadline with explicit IST indicator
 */
export function formatDeadlineIST(deadline: string | Date | null | undefined): string | null {
  return formatDateTimeIST(deadline, { monthFormat: 'long' });
}

/**
 * Parse an incoming date/time string into a normalized UTC ISO-8601 string for TIMESTAMPTZ.
 * If no timezone offset is provided, explicitly assumes Asia/Kolkata (+05:30).
 */
export function parseToTimestamptz(
  input: string | null | undefined,
  defaultOffset: string = IST_OFFSET_STRING
): string | null {
  if (input === null || input === undefined) {
    return null;
  }
  if (typeof input !== 'string') {
    throw new Error('Invalid timestamp format: input must be a string');
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  // Checks for explicit timezone specifier (Z or +HH:MM / -HH:MM / +HHMM / -HHMM)
  const hasOffset = /Z|[+-]\d{2}:?\d{2}$/i.test(trimmed);
  let d: Date;
  if (hasOffset) {
    d = new Date(trimmed);
  } else {
    // Normalizes space to 'T' and appends default IST offset
    const isoLike = trimmed.replace(' ', 'T');
    d = new Date(isoLike + defaultOffset);
  }
  if (isNaN(d.getTime())) {
    throw new Error(`Invalid timestamp format: "${input}" could not be parsed.`);
  }
  return d.toISOString();
}
