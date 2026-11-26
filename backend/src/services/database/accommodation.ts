import type { DatabaseConnection } from './connection.ts';

type Status = 'pending' | 'approved' | 'on_hold';
interface AccommodationRequest {
  team_id: string;
  edition_slug: string;
  origin: string;
  places: number;
  status: Status;
  created_at: string;
  details?: {
    members: { id: string; name: string }[];
    contactName: string;
    arrivalWindow: string | null;
    needs: string | null;
  };
}
export interface AccommodationSelection {
  memberIds: string[];
  contactId: string;
  arrivalWindow: string | null;
  needs: string | null;
}

interface Squad {
  id: string;
  status: string;
  amount_paid?: number | string | null;
  participants?: { id: string; name: string; phone?: string }[];
}

const mockRequests = new Map<string, AccommodationRequest>();
const publicFields = 'team_id, origin, places, status, created_at, reviewed_at, details';
const adminFields = `${publicFields}, contact_phone, teams(team_name, public_id, status, amount_paid)`;
const mockContactPhones = new Map<string, string>();

export function isAccommodationEligible(squad: Squad) {
  return ['confirmed', 'checked_in'].includes(squad.status) && Number(squad.amount_paid) > 0;
}

export class AccommodationService {
  private readonly connection: DatabaseConnection;

  constructor(connection: DatabaseConnection) {
    this.connection = connection;
  }

  async get(edition: string, teamId: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').select(publicFields)
        .eq('edition_slug', edition).eq('team_id', teamId).maybeSingle();
      if (error) throw error;
      return data;
    }
    return mockRequests.get(`${edition}:${teamId}`) ?? null;
  }

  async submit(edition: string, squad: Squad, origin: string, selection: AccommodationSelection) {
    this.connection.assertCanExecute();
    if (!isAccommodationEligible(squad)) throw { code: '42501' };
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.rpc('request_squad_accommodation_with_details', {
        p_team_id: squad.id, p_edition_slug: edition, p_origin: origin,
        p_member_ids: selection.memberIds, p_contact_id: selection.contactId,
        p_arrival_window: selection.arrivalWindow, p_needs: selection.needs,
      }).select(publicFields).single();
      if (error) throw error;
      return data;
    }
    const roster = new Map(squad.participants?.map((member) => [member.id, member]));
    const members = selection.memberIds.map((id) => roster.get(id));
    const contact = roster.get(selection.contactId);
    if (!contact || !members.length || !members.every((member) => member !== undefined)) throw { code: '22023' };
    const key = `${edition}:${squad.id}`;
    const request = mockRequests.get(key) ?? {
      team_id: squad.id, edition_slug: edition, origin, places: members.length, status: 'pending', created_at: new Date().toISOString(),
      details: {
        members: members.map(({ id, name }) => ({ id, name })),
        contactName: contact.name, arrivalWindow: selection.arrivalWindow, needs: selection.needs,
      },
    };
    if (!mockRequests.has(key) && contact.phone) mockContactPhones.set(key, contact.phone);
    mockRequests.set(key, request);
    return request;
  }

  async list(edition: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests')
        .select(adminFields)
        .eq('edition_slug', edition).order('created_at');
      if (error) throw error;
      return data;
    }
    return [...mockRequests.values()].filter((request) => request.edition_slug === edition)
      .map((request) => ({ ...request, contact_phone: mockContactPhones.get(`${edition}:${request.team_id}`) }));
  }

  async review(edition: string, teamId: string, status: Exclude<Status, 'pending'>, expectedStatus: Status, reviewer: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    const review = { status, reviewed_at: new Date().toISOString(), reviewed_by: reviewer };
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').update(review)
        .eq('edition_slug', edition).eq('team_id', teamId).eq('status', expectedStatus)
        .select(adminFields).maybeSingle();
      if (error) throw error;
      return data;
    }
    const request = mockRequests.get(`${edition}:${teamId}`);
    if (!request || request.status !== expectedStatus) return null;
    const { reviewed_by: _, ...visibleReview } = review;
    Object.assign(request, visibleReview);
    return { ...request, contact_phone: mockContactPhones.get(`${edition}:${teamId}`) };
  }
}
