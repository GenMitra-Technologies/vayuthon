import type { DatabaseService } from './supabase.ts';

type WaitlistRow = {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  squad_details?: Record<string, unknown> | null;
  status: string;
  notified_at?: string | null;
  created_at: string;
};
type Grant = { waitlist_id: string; consumed_team_id: string | null };
type GrantState = 'used' | 'granted';
type WaitlistQueue = 'active' | 'granted' | 'history';

const timestamp = (value?: string | null) => Date.parse(value || '') || 0;
const isOpen = (row: WaitlistRow) => ['waiting', 'notified'].includes(row.status);

export function buildWaitlistQueue(rows: WaitlistRow[], registeredEmails: ReadonlySet<string>, grants: Grant[]) {
  const grantById = new Map<string, GrantState>(grants.map(grant => [grant.waitlist_id, grant.consumed_team_id ? 'used' : 'granted']));
  const groups = new Map<string, WaitlistRow[]>();
  for (const row of [...rows].sort((a, b) => timestamp(a.created_at) - timestamp(b.created_at) || a.id.localeCompare(b.id))) {
    const key = row.email.trim().toLowerCase() || row.id;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups].map(([email, group]) => {
    const used = group.find(row => grantById.get(row.id) === 'used');
    const granted = group.find(row => grantById.get(row.id) === 'granted');
    const pending = group.filter(isOpen);
    const hasSquad = registeredEmails.has(email);
    const row = used ?? granted ?? pending[0] ?? group[group.length - 1];
    const registrationGrant = grantById.get(row.id);
    const queue: WaitlistQueue = hasSquad || used ? 'history' : granted && isOpen(granted) ? 'granted' : isOpen(row) ? 'active' : 'history';
    const notifiedAt = (isOpen(row) ? pending : group).reduce<string | null>(
      (latest, entry) => timestamp(entry.notified_at) > timestamp(latest) ? entry.notified_at ?? null : latest, null,
    );
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      squadDetails: row.squad_details,
      status: hasSquad ? 'registered' : isOpen(row) && (notifiedAt || pending.some(entry => entry.status === 'notified')) ? 'notified' : row.status,
      queue,
      notifiedAt,
      registrationGrant,
      createdAt: group[0].created_at,
    };
  });
}

export function ownWaitlistStatus(queue: ReturnType<typeof buildWaitlistQueue>, email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const match = queue.find(row => row.email.trim().toLowerCase() === normalized);
  if (!match) return null;
  if (match.status === 'registered') return { status: 'registered' as const };
  if (match.queue !== 'active') return { status: 'closed' as const };
  const position = queue.filter(row => row.queue === 'active').indexOf(match) + 1;
  return { status: 'waiting' as const, position };
}

export function countActiveWaitlist(queue: ReturnType<typeof buildWaitlistQueue>) {
  return queue.filter(entry => entry.queue === 'active').length;
}

export async function readActiveWaitlistCount(
  db: Pick<DatabaseService, 'getWaitlist' | 'getRegistrationFollowUpAccounts' | 'waitlistCaptainGrants'>,
  edition: string,
) {
  const entries = await db.getWaitlist(edition, true);
  if (!entries.some(isOpen)) return 0;
  const [{ registeredEmails }, grants] = await Promise.all([
    db.getRegistrationFollowUpAccounts(edition),
    db.waitlistCaptainGrants(edition),
  ]);
  return countActiveWaitlist(buildWaitlistQueue(entries, registeredEmails, grants));
}
