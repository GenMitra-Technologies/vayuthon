import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';
import { readAllPages } from '../paged-query.ts';

function normalizeMobile(value: unknown) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

function isActiveTeam(team: any) {
  return !['cancelled', 'canceled'].includes(String(team.status || '').toLowerCase());
}

export class RegistrationRemindersService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig' | 'updateTeamReminder'>;

  constructor(
    connection: RegistrationRemindersService['connection'],
    db: RegistrationRemindersService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getUnpaidRegistrations(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('teams')
        .select('id, edition_slug, team_name, captain_name, captain_email, captain_phone, status, created_at, checkout_started_at, last_reminder_sent_at, reminders_sent_count, unsubscribed_from_reminders, payments(order_id, provider, amount, status, created_at, upgrade_for_plan, plan_change_retired_at)')
        .eq('edition_slug', editionSlug)
        .not('status', 'in', '("confirmed","checked_in","cancelled","canceled","waitlisted")')
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Unable to load unpaid registrations: ${error.message}`);
      return data || [];
    }
    return mockStorage.teams
      .filter((t: any) => t.edition_slug === editionSlug && !['confirmed', 'checked_in', 'cancelled', 'canceled', 'waitlisted'].includes(String(t.status || '').toLowerCase()))
      .map((t: any) => {
        const payments = mockStorage.payments.filter((p: any) => p.team_id === t.id);
        return {
          id: t.id,
          edition_slug: t.edition_slug,
          team_name: t.team_name,
          captain_name: t.captain_name,
          captain_email: t.captain_email,
          captain_phone: t.captain_phone,
          status: t.status,
          created_at: t.created_at,
          checkout_started_at: t.checkout_started_at || null,
          last_reminder_sent_at: t.last_reminder_sent_at || null,
          reminders_sent_count: Number(t.reminders_sent_count || 0),
          unsubscribed_from_reminders: Boolean(t.unsubscribed_from_reminders),
          payments,
        };
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async getPendingSquadAccounts(editionSlug: string) {
    return (await this.getRegistrationFollowUpAccounts(editionSlug)).pendingSquadAccounts;
  }

  async getRegistrationFollowUpAccounts(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const registrationOpenedAt = config.registration_open_at ? new Date(config.registration_open_at).getTime() : NaN;
    const cutoff = Number.isFinite(registrationOpenedAt)
      ? registrationOpenedAt
      : Date.now() - 30 * 24 * 60 * 60 * 1000;

    let profiles: any[];
    let participants: any[];
    let teams: any[];
    if (this.connection.isLive && this.connection.client) {
      const [profileRows, participantRows, teamRows] = await Promise.all([
        readAllPages<any>((from, to) => this.connection.client!
          .from('profiles')
          .select('id, full_name, email, phone, role, created_at', from === 0 ? { count: 'exact' } : undefined)
          .in('role', ['participant', 'captain'])
          .gte('created_at', new Date(cutoff).toISOString())
          .order('created_at', { ascending: false })
          .range(from, to), 'pending-squad profiles'),
        readAllPages<any>((from, to) => this.connection.client!
          .from('participants')
          .select('team_id, user_id, email, phone')
          .eq('edition_slug', editionSlug)
          .range(from, to), 'edition participants'),
        readAllPages<any>((from, to) => this.connection.client!
          .from('teams')
          .select('id, captain_user_id, captain_email, captain_phone, status')
          .eq('edition_slug', editionSlug)
          .range(from, to), 'edition squads'),
      ]);
      profiles = profileRows;
      participants = participantRows;
      teams = teamRows.filter(isActiveTeam);
    } else {
      profiles = mockStorage.profiles.filter((profile: any) =>
        ['participant', 'captain'].includes(String(profile.role || '').toLowerCase())
        && new Date(profile.created_at || 0).getTime() >= cutoff,
      );
      teams = (mockStorage.teams as any[]).filter((team) => team.edition_slug === editionSlug && isActiveTeam(team));
      const teamIds = new Set(teams.map((team) => team.id));
      participants = (mockStorage.participants as any[]).filter((participant) =>
        participant.edition_slug === editionSlug && teamIds.has(participant.team_id),
      );
    }

    const activeTeamIds = new Set(teams.map((team) => team.id));
    const linkedUserIds = new Set<string>();
    const linkedEmails = new Set<string>();
    const linkedPhones = new Set<string>();
    for (const team of teams) {
      if (team.captain_user_id) linkedUserIds.add(String(team.captain_user_id));
      if (team.captain_email) linkedEmails.add(String(team.captain_email).trim().toLowerCase());
      const phone = normalizeMobile(team.captain_phone);
      if (phone) linkedPhones.add(phone);
    }
    for (const participant of participants) {
      if (!activeTeamIds.has(participant.team_id)) continue;
      if (participant.user_id) linkedUserIds.add(String(participant.user_id));
      if (participant.email) linkedEmails.add(String(participant.email).trim().toLowerCase());
      const phone = normalizeMobile(participant.phone);
      if (phone) linkedPhones.add(phone);
    }

    const waitingTeamIds = new Set(teams.filter(team => team.status === 'waitlisted').map(team => team.id));
    const registeredEmails = new Set<string>();
    const registeredUserIds = new Set<string>();
    const addRegistered = (id: unknown, email: unknown) => {
      if (id) registeredUserIds.add(String(id));
      const normalized = String(email || '').trim().toLowerCase();
      if (normalized) registeredEmails.add(normalized);
    };
    for (const team of teams) {
      if (!waitingTeamIds.has(team.id)) addRegistered(team.captain_user_id, team.captain_email);
    }
    for (const member of participants) {
      if (activeTeamIds.has(member.team_id) && !waitingTeamIds.has(member.team_id)) addRegistered(member.user_id, member.email);
    }
    for (const profile of profiles) {
      if (registeredUserIds.has(String(profile.id))) addRegistered(null, profile.email);
    }

    const pendingSquadAccounts = profiles
      .filter((profile) => {
        const email = String(profile.email || '').trim().toLowerCase();
        const phone = normalizeMobile(profile.phone);
        return !linkedUserIds.has(String(profile.id))
          && !(email && linkedEmails.has(email))
          && !(phone && linkedPhones.has(phone));
      })
      .map((profile) => ({
        id: profile.id,
        full_name: profile.full_name,
        email: profile.email,
        phone: profile.phone,
        role: profile.role,
        created_at: profile.created_at,
      }));
    return { pendingSquadAccounts, registeredEmails };
  }

  async updateTeamReminder(teamId: string, updates: {
    reminders_sent_count?: number;
    last_reminder_sent_at?: string;
    unsubscribed_from_reminders?: boolean;
    checkout_started_at?: string;
  }) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('teams')
        .update(updates)
        .eq('id', teamId);
      if (error) throw new Error(`Unable to update team reminder status: ${error.message}`);
      return;
    }
    const team = mockStorage.teams.find((t: any) => t.id === teamId);
    if (team) {
      Object.assign(team, updates);
    }
  }

  async unsubscribeFromReminders(teamId: string) {
    return this.db.updateTeamReminder(teamId, { unsubscribed_from_reminders: true });
  }

  async getDailySentReminderCount(editionSlug: string): Promise<number> {
    this.connection.assertCanExecute();
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    if (this.connection.isLive && this.connection.client) {
      const { count, error } = await this.connection.client
        .from('email_logs')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .like('template_type', 'reminder_%')
        .gte('created_at', since);
      if (error) {
        console.warn('[SupabaseService] getDailySentReminderCount error:', error.message);
        return 0;
      }
      return count || 0;
    }
    const sinceMs = Date.now() - 24 * 3600 * 1000;
    return mockStorage.sentEmails.filter(
      (e: any) =>
        e.edition_slug === editionSlug &&
        e.template_type?.startsWith('reminder_') &&
        new Date(e.created_at || Date.now()).getTime() >= sinceMs &&
        e.metadata?.success !== false
    ).length;
  }

  async getCompletingPaymentCount(editionSlug: string, windowMinutes = 15): Promise<number> {
    this.connection.assertCanExecute();
    const cutoff = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    if (this.connection.isLive && this.connection.client) {
      const { count, error } = await this.connection.client
        .from('teams')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .not('status', 'in', '("confirmed","checked_in")')
        .gte('checkout_started_at', cutoff);
      if (error) {
        console.warn('[DatabaseService] Failed to get completing payment count:', error.message);
        return 0;
      }
      return count || 0;
    }
    const cutoffMs = Date.now() - windowMinutes * 60 * 1000;
    return mockStorage.teams.filter((t: any) =>
      t.edition_slug === editionSlug &&
      !['confirmed', 'checked_in'].includes(t.status) &&
      (
        (t.checkout_started_at && new Date(t.checkout_started_at).getTime() >= cutoffMs) ||
        mockStorage.payments.some((p: any) => p.team_id === t.id && p.status !== 'success' && p.status !== 'paid' && new Date(p.created_at).getTime() >= cutoffMs)
      )
    ).length;
  }

  async recordAbandonmentFeedback(params: {
    editionSlug: string;
    teamId: string;
    reason: string;
    notes?: string;
  }) {
    this.connection.assertCanExecute();
    const cleanReason = params.reason.trim().toLowerCase();
    const valid = ['price', 'teammates', 'dates', 'other'];
    const normalizedReason = valid.includes(cleanReason) ? cleanReason : 'other';

    const record = {
      edition_slug: params.editionSlug,
      team_id: params.teamId,
      reason: normalizedReason,
      notes: params.notes ? params.notes.trim() : null,
      created_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('abandoned_registration_feedback')
        .insert(record)
        .select('*')
        .single();
      if (error) throw new Error(`Unable to record feedback: ${error.message}`);
      return data;
    }

    const row = {
      id: crypto.randomUUID(),
      ...record,
    };
    mockStorage.abandonedFeedback.push(row);
    return row;
  }

  async getAbandonmentFeedbackSummary(editionSlug: string) {
    this.connection.assertCanExecute();
    let rows: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('abandoned_registration_feedback')
        .select('*')
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Unable to load feedback: ${error.message}`);
      rows = data || [];
    } else {
      rows = mockStorage.abandonedFeedback.filter((f: any) => f.edition_slug === editionSlug);
    }

    const summary = {
      price: 0,
      teammates: 0,
      dates: 0,
      other: 0,
      total: rows.length,
    };

    for (const row of rows) {
      const r = (row.reason || '').toLowerCase();
      if (r === 'price') summary.price++;
      else if (r === 'teammates') summary.teammates++;
      else if (r === 'dates') summary.dates++;
      else summary.other++;
    }

    return summary;
  }

  async logSentEmail(entry: {
    editionSlug: string;
    recipientEmail: string;
    templateType: string;
    teamId?: string;
    subject: string;
    metadata?: Record<string, unknown>;
  }) {
    this.connection.assertCanExecute();
    const record = {
      edition_slug: entry.editionSlug,
      recipient_email: entry.recipientEmail.trim().toLowerCase(),
      template_type: entry.templateType,
      team_id: entry.teamId || null,
      subject: entry.subject,
      metadata: entry.metadata || {},
      created_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      try {
        await this.connection.client.from('email_logs').insert(record);
      } catch (err) {
        console.warn('[DatabaseService] Failed to insert email_log:', err);
      }
      return;
    }

    mockStorage.sentEmails.push({
      id: crypto.randomUUID(),
      ...record,
    });
  }
}
