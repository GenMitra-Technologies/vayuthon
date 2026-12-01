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
    college?: string;
    boys?: number;
    girls?: number;
  };
}
interface Consent {
  version: string;
  outstation: true;
  college: string;
  boys: number;
  girls: number;
  hasMinors: boolean;
  guardianPermission: boolean;
  acknowledgments: Record<string, boolean>;
  participantId: string;
  participantName: string;
}

export interface AccommodationSelection {
  memberIds: string[];
  contactId: string;
  arrivalWindow: string | null;
  needs: string | null;
  consent: Consent;
}

interface Squad {
  id: string;
  status: string;
  team_name?: string;
  amount_paid?: number | string | null;
  participants?: { id: string; name: string; phone?: string }[];
}

const mockRequests = new Map<string, AccommodationRequest>();
const publicFields = 'team_id, origin, places, status, created_at, reviewed_at, details';
const adminFields = `${publicFields}, contact_phone, consent, teams(team_name, public_id, status, amount_paid)`;
const mockReviewDetails = new Map<string, {
  contact_phone?: string;
  consent: Consent & { teamName?: string; acceptedAt: string };
}>();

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
      const { data, error } = await client.rpc('request_squad_accommodation_with_consent', {
        p_team_id: squad.id, p_edition_slug: edition, p_origin: origin,
        p_member_ids: selection.memberIds, p_contact_id: selection.contactId,
        p_arrival_window: selection.arrivalWindow, p_needs: selection.needs, p_consent: selection.consent,
      }).select(publicFields).single();
      if (error) throw error;
      return data;
    }
    const roster = new Map(squad.participants?.map((member) => [member.id, member]));
    const members = selection.memberIds.map((id) => roster.get(id));
    const contact = roster.get(selection.contactId);
    if (!contact || !members.length || !members.every((member) => member !== undefined)) throw { code: '22023' };
    const key = `${edition}:${squad.id}`;
    const { college, boys, girls } = selection.consent;
    const existing = mockRequests.get(key);
    if (existing) return existing;
    const request: AccommodationRequest = {
      team_id: squad.id, edition_slug: edition, origin, places: members.length, status: 'pending', created_at: new Date().toISOString(),
      details: {
        members: members.map(({ id, name }) => ({ id, name })),
        contactName: contact.name, arrivalWindow: selection.arrivalWindow, needs: selection.needs, college, boys, girls,
      },
    };
    mockReviewDetails.set(key, {
      contact_phone: contact.phone,
      consent: { ...selection.consent, teamName: squad.team_name, acceptedAt: request.created_at },
    });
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
      .map((request) => ({ ...request, ...mockReviewDetails.get(`${edition}:${request.team_id}`) }));
  }

  async countPending(edition: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { count, error } = await client.from('accommodation_requests')
        .select('team_id', { count: 'exact', head: true })
        .eq('edition_slug', edition).eq('status', 'pending');
      if (error) throw error;
      return count ?? 0;
    }
    return [...mockRequests.values()].filter((request) => request.edition_slug === edition && request.status === 'pending').length;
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
    return { ...request, ...mockReviewDetails.get(`${edition}:${teamId}`) };
  }
}
