import type { DatabaseConnection } from './connection.ts';

export type AccommodationStatus = 'pending' | 'approved' | 'on_hold' | 'rejected' | 'cancelled';
type Status = AccommodationStatus;
interface AccommodationRequest {
  team_id: string;
  edition_slug: string;
  origin: string;
  places: number;
  status: Status;
  created_at: string;
  request_revision?: number;
  decision_reason?: string | null;
  pending_guest_change?: GuestChange | null;
  guest_change_outcome?: { status: 'accepted' | 'declined'; reason?: string; consent?: Consent } | null;
  captain_remark?: string | null;
  captain_remark_revision?: number;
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
type CaptainRequest = Pick<AccommodationRequest, 'team_id' | 'origin' | 'places' | 'status' | 'created_at'
  | 'details' | 'captain_remark' | 'request_revision' | 'decision_reason'> & {
    guest_change_pending?: boolean;
    guest_change_outcome?: { status: 'accepted' | 'declined'; reason?: string } | null;
  };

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

export interface GuestChange extends AccommodationSelection {
  origin: string;
  proposedAt: string;
  memberNames: string[];
  legacyCaptainEmail?: string;
}

interface Squad {
  id: string;
  status: string;
  team_name?: string;
  amount_paid?: number | string | null;
  participants?: { id: string; name: string; phone?: string }[];
}

type ApplicantCaptain = { id: string; legacyCaptainEmail?: string };

const mockRequests = new Map<string, AccommodationRequest>();
const publicFields = 'team_id, origin, places, status, created_at, reviewed_at, details';
const adminRevisionFields = 'request_revision, decision_reason, pending_guest_change, guest_change_outcome';
const adminFields = `${publicFields}, ${adminRevisionFields}, contact_phone, consent, captain_remark, captain_remark_revision, teams(team_name, public_id, status, amount_paid)`;
const mockReviewDetails = new Map<string, {
  contact_phone?: string;
  consent: Consent & { teamName?: string; acceptedAt: string };
}>();
const mockCaptainRemarks = new Map<string, { captain_remark: string; captain_remark_revision: number }>();

export function isAccommodationEligible(squad: Squad) {
  return ['confirmed', 'checked_in'].includes(squad.status) && Number(squad.amount_paid) > 0;
}

export class AccommodationService {
  private readonly connection: DatabaseConnection;

  constructor(connection: DatabaseConnection) {
    this.connection = connection;
  }

  async get(edition: string, teamId: string, applicantCaptain?: ApplicantCaptain): Promise<CaptainRequest | null> {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      if (applicantCaptain) {
        const query = client.from('accommodation_requests')
          .select(`${publicFields}, ${adminRevisionFields}, captain_remark, teams!inner(id)`)
          .eq('edition_slug', edition).eq('team_id', teamId)
          .eq('consent->>participantId', applicantCaptain.id)
          .eq('teams.edition_slug', edition).neq('teams.status', 'cancelled');
        const { data, error } = await (applicantCaptain.legacyCaptainEmail
          ? query.is('teams.captain_user_id', null).eq('teams.captain_email', applicantCaptain.legacyCaptainEmail)
          : query.eq('teams.captain_user_id', applicantCaptain.id)).maybeSingle();
        if (error) throw error;
        if (data) {
          const { teams: _, pending_guest_change, guest_change_outcome, ...request } = data as unknown as AccommodationRequest & { teams: unknown };
          return { ...request, guest_change_pending: Boolean(pending_guest_change),
            guest_change_outcome: guest_change_outcome && { status: guest_change_outcome.status, reason: guest_change_outcome.reason } };
        }
      }
      const { data, error } = await client.from('accommodation_requests').select(publicFields)
        .eq('edition_slug', edition).eq('team_id', teamId).maybeSingle();
      if (error) throw error;
      return data;
    }
    const key = `${edition}:${teamId}`;
    const request = mockRequests.get(key);
    if (!request) return null;
    const { request_revision, decision_reason, pending_guest_change, guest_change_outcome, ...summary } = request;
    const remark = mockCaptainRemarks.get(key);
    return applicantCaptain && mockReviewDetails.get(key)?.consent.participantId === applicantCaptain.id
      ? { ...summary, request_revision: request_revision ?? 0, decision_reason, guest_change_pending: Boolean(pending_guest_change),
          guest_change_outcome: guest_change_outcome && { status: guest_change_outcome.status, reason: guest_change_outcome.reason }, captain_remark: remark?.captain_remark }
      : summary;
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
      .map((request) => this.mockAdminRequest(edition, request));
  }

  async getForReview(edition: string, teamId: string): Promise<AccommodationRequest | null> {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').select(adminFields)
        .eq('edition_slug', edition).eq('team_id', teamId).maybeSingle();
      if (error) throw error;
      return data as AccommodationRequest | null;
    }
    const request = mockRequests.get(`${edition}:${teamId}`);
    return request ? this.mockAdminRequest(edition, request) : null;
  }

  async updateRequest(edition: string, teamId: string, revision: number, update: Record<string, unknown>) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').update(update)
        .eq('edition_slug', edition).eq('team_id', teamId).eq('request_revision', revision)
        .select(adminFields).maybeSingle();
      if (error) throw error;
      return data;
    }
    const request = mockRequests.get(`${edition}:${teamId}`);
    if (!request || (request.request_revision ?? 0) !== revision) return null;
    Object.assign(request, update, { request_revision: revision + 1 });
    return this.mockAdminRequest(edition, request);
  }

  async acceptGuestChange(edition: string, teamId: string, revision: number, reviewer: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.rpc('apply_accommodation_guest_change', {
        p_edition: edition, p_team: teamId, p_revision: revision, p_reviewer: reviewer,
      });
      if (error) throw error;
      return data ? this.getForReview(edition, teamId) : null;
    }
    const request = await this.getForReview(edition, teamId);
    const change = request?.pending_guest_change;
    if (!request || !change || ['rejected', 'cancelled'].includes(request.status)) return null;
    const contactName = change.memberNames[change.memberIds.indexOf(change.contactId)] ?? request.details?.contactName;
    return this.updateRequest(edition, teamId, revision, {
      places: change.memberIds.length, origin: change.origin, details: {
        members: change.memberIds.map((id, i) => ({ id, name: change.memberNames[i] })),
        contactName, arrivalWindow: change.arrivalWindow, needs: change.needs,
        college: change.consent.college, boys: change.consent.boys, girls: change.consent.girls,
      }, pending_guest_change: null, guest_change_outcome: { status: 'accepted', consent: change.consent },
    });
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
    return this.mockAdminRequest(edition, request);
  }

  async saveCaptainRemark(edition: string, teamId: string, remark: string, expectedRevision: number) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    const update = { captain_remark: remark, captain_remark_revision: expectedRevision + 1 };
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').update(update)
        .eq('edition_slug', edition).eq('team_id', teamId).eq('captain_remark_revision', expectedRevision)
        .select(adminFields).maybeSingle();
      if (error) throw error;
      return data;
    }
    const key = `${edition}:${teamId}`;
    const request = mockRequests.get(key);
    if (!request || (mockCaptainRemarks.get(key)?.captain_remark_revision ?? 0) !== expectedRevision) return null;
    mockCaptainRemarks.set(key, update);
    return this.mockAdminRequest(edition, request);
  }

  private mockAdminRequest(edition: string, request: AccommodationRequest) {
    const key = `${edition}:${request.team_id}`;
    return { request_revision: 0, ...request, ...mockReviewDetails.get(key), captain_remark: null, captain_remark_revision: 0, ...mockCaptainRemarks.get(key) };
  }
}
