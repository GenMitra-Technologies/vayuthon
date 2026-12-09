export const crmStatuses = {
  new: 'Not contacted',
  contacted: 'Contacted',
  interested: 'Interested',
  no_reply: 'No reply',
  follow_up: 'Callback scheduled',
  needs_help: 'Needs help',
  converted: 'Closed (converted)',
  not_interested: 'Closed (not interested)',
} as const;
export const crmQueues = {
  mine: 'My leads',
  unassigned: 'Unassigned',
  today: 'Due today',
  overdue: 'Overdue',
} as const;
export type CrmQueue = keyof typeof crmQueues;
export const crmContactChannels = { call: 'Call', whatsapp: 'WhatsApp', email: 'Email' } as const;
export type CrmContactChannel = keyof typeof crmContactChannels;

export function istClock(at = new Date()) {
  const iso = new Date(at.getTime() + (5 * 60 + 30) * 60_000).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}
export function validCrmDate(date: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date + 'T');
}
export function validCrmTime(time: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function matchesCrmQueue(lead: { owner_id?: string; stage?: string; next_follow_up_at?: string; follow_up_time?: string } | null,
    queue: CrmQueue, actorId: string, clock = istClock()) {
  if (lead?.stage === 'converted' || lead?.stage === 'not_interested') return false;
  if (queue === 'mine') return lead?.owner_id === actorId;
  if (queue === 'unassigned') return !lead?.owner_id;
  const date = lead?.next_follow_up_at;
  if (!date) return false;
  if (queue === 'today') return date === clock.day;
  return date < clock.day || (date === clock.day && Boolean(lead?.follow_up_time && lead.follow_up_time.slice(0, 5) < clock.time));
}
