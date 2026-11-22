const eventTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatEventTime(value: string | number) {
  const timestamp = typeof value === 'string' ? Date.parse(value) : value;
  return Number.isFinite(timestamp) ? `${eventTime.format(timestamp)} IST` : 'Time unavailable';
}

export function getSubmissionWindow(start: string | null, deadline: string | null, now: number, ended: boolean) {
  const startMs = start ? Date.parse(start) : NaN;
  const deadlineMs = deadline ? Date.parse(deadline) : NaN;

  if (ended) return 'Closed';
  if (!Number.isFinite(startMs) || !Number.isFinite(deadlineMs) || startMs >= deadlineMs) return 'Not scheduled';
  if (now < startMs) return 'Upcoming';
  if (now >= deadlineMs) return 'Closed';
  return 'Open';
}
