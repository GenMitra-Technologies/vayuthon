import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class MentorTicketsService {
  private readonly connection: Pick<DatabaseConnection, 'client'>;
  private readonly db: Pick<DatabaseService, 'getEventConfig'>;

  constructor(
    connection: MentorTicketsService['connection'],
    db: MentorTicketsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ==========================================
  // 1. MENTOR HELP TICKETS (LIVE DISPATCH)
  // ==========================================
  async createMentorTicket(
    squadId: string,
    editionSlug: string,
    input: { title: string; description: string; domain: string; urgency: string; tableNumber?: string },
    userId: string
  ) {
    const config = await this.db.getEventConfig(editionSlug);
    if (['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAFT'].includes(config.status)) {
      throw new Error('Mentor assistance is unavailable until the hacking sprint begins.');
    }
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Mentor help desk is closed for edition ${editionSlug}.`);
    }
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('mentor_tickets')
        .insert({
          squad_id: squadId,
          edition_slug: editionSlug,
          title: input.title,
          description: input.description,
          domain: input.domain,
          urgency: input.urgency,
          table_number: input.tableNumber || null,
          status: 'open',
        })
        .select()
        .single();
      if (error) throw new Error(`Failed to create mentor ticket: ${error.message}`);
      return data;
    }

    const team = (mockStorage.teams as any[]).find((t) => t.id === squadId);
    if (!team) throw new Error('Squad not found');

    const newTicket = {
      id: `tkt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      squad_id: squadId,
      edition_slug: editionSlug,
      title: input.title,
      description: input.description,
      domain: input.domain,
      urgency: input.urgency,
      table_number: input.tableNumber || team.table_number || 'TBA',
      status: 'open',
      claimed_by: null,
      claimed_at: null,
      resolved_at: null,
      resolution_notes: null,
      created_at: new Date().toISOString(),
    };
    (mockStorage.mentorTickets as any[]).push(newTicket);
    return newTicket;
  }

  async getMentorTickets(editionSlug: string, squadId?: string) {
    if (this.connection.client) {
      let query = this.connection.client
        .from('mentor_tickets')
        .select('*, teams:squad_id(team_name, solution_medium, table_number), profiles:claimed_by(full_name, email)')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (squadId) query = query.eq('squad_id', squadId);
      let { data, error } = await query;
      if (error) {
        console.warn('[DatabaseService] getMentorTickets join failed, retrying without join:', error.message);
        let fallbackQuery = this.connection.client
          .from('mentor_tickets')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false });
        if (squadId) fallbackQuery = fallbackQuery.eq('squad_id', squadId);
        const fallbackRes = await fallbackQuery;
        if (fallbackRes.error) {
          throw new Error(`Failed to load mentor tickets: ${fallbackRes.error.message}`);
        }
        data = fallbackRes.data;
      }
      return (data || []).map((t: any) => ({
        ...t,
        squad_name: t.teams?.team_name || t.squad_name || 'Unknown Squad',
        squad_track: t.teams?.solution_medium || t.squad_track || 'General',
        table_number: t.table_number || t.teams?.table_number || 'Desk TBA',
        claimed_by_name: t.profiles?.full_name || t.claimed_by_name || null,
      }));
    }

    let tickets = (mockStorage.mentorTickets as any[]).filter(
      (t) => t.edition_slug === editionSlug
    );
    if (squadId) {
      tickets = tickets.filter((t) => t.squad_id === squadId);
    }

    return tickets.map((t) => {
      const team = (mockStorage.teams as any[]).find((tm) => tm.id === t.squad_id);
      const mentor = t.claimed_by ? (mockStorage.profiles as any[]).find((p) => p.id === t.claimed_by) : null;
      return {
        ...t,
        squad_name: team?.name || team?.team_name || 'Unknown Squad',
        squad_track: team?.track || team?.solution_medium || 'General',
        table_number: t.table_number || team?.table_number || 'Desk TBA',
        claimed_by_name: mentor?.name || mentor?.full_name || null,
      };
    });
  }

  async claimMentorTicket(ticketId: string, mentorUserId: string) {
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('mentor_tickets')
        .update({
          status: 'claimed',
          claimed_by: mentorUserId,
          claimed_at: new Date().toISOString(),
        })
        .eq('id', ticketId)
        .eq('status', 'open')
        .select()
        .single();
      if (error) throw new Error(`Failed to claim ticket: ${error.message}`);
      return data;
    }

    const ticket = (mockStorage.mentorTickets as any[]).find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket not found');
    if (ticket.status !== 'open') throw new Error(`Ticket is already ${ticket.status}`);

    ticket.status = 'claimed';
    ticket.claimed_by = mentorUserId;
    ticket.claimed_at = new Date().toISOString();
    return ticket;
  }

  async releaseMentorTicket(ticketId: string, mentorUserId: string, editionSlug: string) {
    const changes = { status: 'open', claimed_by: null, claimed_at: null };
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('mentor_tickets')
        .update(changes)
        .eq('id', ticketId)
        .eq('edition_slug', editionSlug)
        .eq('status', 'claimed')
        .eq('claimed_by', mentorUserId)
        .select()
        .maybeSingle();
      if (error) throw new Error(`Failed to return ticket: ${error.message}`);
      if (!data) throw new Error('Only your currently claimed requests can be returned to the queue.');
      return data;
    }

    const ticket = (mockStorage.mentorTickets as any[]).find((t) =>
      t.id === ticketId && t.edition_slug === editionSlug &&
      t.status === 'claimed' && t.claimed_by === mentorUserId
    );
    if (!ticket) throw new Error('Only your currently claimed requests can be returned to the queue.');
    return Object.assign(ticket, changes);
  }

  async resolveMentorTicket(ticketId: string, mentorUserId: string, resolutionNotes?: string) {
    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('mentor_tickets')
        .update({
          status: 'resolved',
          resolved_at: new Date().toISOString(),
          resolution_notes: resolutionNotes || 'Resolved during mentor session.',
        })
        .eq('id', ticketId)
        .eq('status', 'claimed')
        .eq('claimed_by', mentorUserId)
        .select()
        .single();
      if (error) throw new Error(`Failed to resolve ticket: ${error.message}`);
      return data;
    }

    const ticket = (mockStorage.mentorTickets as any[]).find((t) => t.id === ticketId);
    if (ticket?.status !== 'claimed' || ticket.claimed_by !== mentorUserId) {
      throw new Error('Only your currently claimed requests can be resolved.');
    }

    ticket.status = 'resolved';
    ticket.resolved_at = new Date().toISOString();
    ticket.resolution_notes = resolutionNotes || 'Resolved during mentor session.';
    return ticket;
  }
}
