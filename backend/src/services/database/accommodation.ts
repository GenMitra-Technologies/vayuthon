import type { DatabaseConnection } from './connection.ts';

type Status = 'pending' | 'approved' | 'on_hold';
interface AccommodationRequest {
  team_id: string;
  edition_slug: string;
  origin: string;
  places: number;
  status: Status;
  created_at: string;
}
interface Squad {
  id: string;
  status: string;
  amount_paid?: number | string | null;
  participants?: { id: string }[];
}

const mockRequests = new Map<string, AccommodationRequest>();
const publicFields = 'team_id, origin, places, status, created_at, reviewed_at';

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

  async submit(edition: string, squad: Squad, origin: string, places: number) {
    this.connection.assertCanExecute();
    if (!isAccommodationEligible(squad)) throw { code: '42501' };
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.rpc('request_squad_accommodation', {
        p_team_id: squad.id, p_edition_slug: edition, p_origin: origin, p_places: places,
      }).select(publicFields).single();
      if (error) throw error;
      return data;
    }
    if (places > (squad.participants?.length ?? 0)) throw { code: '22023' };
    const key = `${edition}:${squad.id}`;
    const request = mockRequests.get(key) ?? {
      team_id: squad.id, edition_slug: edition, origin, places, status: 'pending', created_at: new Date().toISOString(),
    };
    mockRequests.set(key, request);
    return request;
  }

  async list(edition: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests')
        .select(`${publicFields}, teams(team_name, public_id, status, amount_paid)`)
        .eq('edition_slug', edition).order('created_at');
      if (error) throw error;
      return data;
    }
    return [...mockRequests.values()].filter((request) => request.edition_slug === edition);
  }

  async review(edition: string, teamId: string, status: Exclude<Status, 'pending'>, expectedStatus: Status, reviewer: string) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    const review = { status, reviewed_at: new Date().toISOString(), reviewed_by: reviewer };
    if (isLive && client) {
      const { data, error } = await client.from('accommodation_requests').update(review)
        .eq('edition_slug', edition).eq('team_id', teamId).eq('status', expectedStatus)
        .select(`${publicFields}, teams(team_name, public_id, status, amount_paid)`).maybeSingle();
      if (error) throw error;
      return data;
    }
    const request = mockRequests.get(`${edition}:${teamId}`);
    if (!request || request.status !== expectedStatus) return null;
    const { reviewed_by: _, ...visibleReview } = review;
    Object.assign(request, visibleReview);
    return request;
  }
}
