import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class VisitorsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;

  constructor(connection: VisitorsService['connection']) {
    this.connection = connection;
  }

  async recordVisitor(params: { editionSlug: string; fullName: string; phone?: string; email?: string; organization?: string; purpose?: string; recordedBy: string; fee: number; paymentStatus: 'not_required' | 'paid'; paymentMethod?: 'cash' | 'upi'; paymentReference?: string }) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) { const { data, error } = await this.connection.client.from('visitors').insert({ edition_slug: params.editionSlug, full_name: params.fullName, phone: params.phone || null, email: params.email || null, organization: params.organization || null, purpose: params.purpose || null, recorded_by: params.recordedBy, fee: params.fee, payment_status: params.paymentStatus, payment_method: params.paymentMethod || null, payment_reference: params.paymentReference || null }).select().single(); if (error) throw new Error(error.message); return data; }
    const visitors = ((mockStorage as any).visitors ||= []);
    const visitor = { id: `visitor_${Date.now()}`, public_id: `VAYU26-VS-${String(visitors.length + 1).padStart(4, '0')}`, edition_slug: params.editionSlug, full_name: params.fullName, phone: params.phone || null, email: params.email || null, organization: params.organization || null, purpose: params.purpose || null, recorded_by: params.recordedBy, fee: params.fee, payment_status: params.paymentStatus, payment_method: params.paymentMethod || null, payment_reference: params.paymentReference || null, checked_in_at: new Date().toISOString(), verified_at: null, verified_by: null }; visitors.push(visitor); return visitor;
  }

  async listVisitors(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const getPage = (after?: string) => {
        let query = client
          .from('visitors')
          .select('id, public_id, full_name, phone, email, organization, purpose, fee, payment_status, payment_method, payment_reference, checked_in_at, recorded_by')
          .eq('edition_slug', editionSlug)
          .order('id', { ascending: true });
        if (after) query = query.gt('id', after);
        return query.limit(250);
      };
      const visitors: NonNullable<Awaited<ReturnType<typeof getPage>>['data']> = [];
      let cursor: string | undefined;
      while (true) {
        const { data, error } = await getPage(cursor);
        if (error || !Array.isArray(data)) throw new Error('Unable to load the visitor register.');
        if (data.length === 0) break;
        for (const visitor of data) {
          if (typeof visitor.id !== 'string' || !visitor.id || (cursor && visitor.id <= cursor) ||
            typeof visitor.checked_in_at !== 'string' || !Number.isFinite(Date.parse(visitor.checked_in_at))) {
            throw new Error('Unable to load the visitor register.');
          }
          visitors.push(visitor);
          cursor = visitor.id;
        }
      }
      return visitors.sort((a, b) =>
        Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at) || b.id.localeCompare(a.id)
      );
    }
    return ((mockStorage as any).visitors || [])
      .filter((visitor: any) => visitor.edition_slug === editionSlug)
      .sort((a: any, b: any) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at) || String(b.id).localeCompare(String(a.id)));
  }

  async verifyVisitor(publicId: string, editionSlug: string, verifiedBy: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data: existing, error: findError } = await this.connection.client
        .from('visitors')
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .eq('edition_slug', editionSlug)
        .eq('public_id', publicId)
        .maybeSingle();
      if (findError) throw new Error(`Database error finding visitor: ${findError.message}`);
      if (!existing) return null;
      if (existing.verified_at) return { visitor: existing, alreadyVerified: true };

      const { data: verified, error: verifyError } = await this.connection.client
        .from('visitors')
        .update({ verified_at: new Date().toISOString(), verified_by: verifiedBy })
        .eq('id', existing.id)
        .is('verified_at', null)
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .maybeSingle();
      if (verifyError) throw new Error(`Database error verifying visitor: ${verifyError.message}`);
      if (verified) return { visitor: verified, alreadyVerified: false };

      const { data: concurrent, error: concurrentError } = await this.connection.client
        .from('visitors')
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .eq('id', existing.id)
        .maybeSingle();
      if (concurrentError) throw new Error(`Database error loading verified visitor: ${concurrentError.message}`);
      return concurrent ? { visitor: concurrent, alreadyVerified: true } : null;
    }

    const visitor = ((mockStorage as any).visitors || []).find((item: any) =>
      item.edition_slug === editionSlug && String(item.public_id).toUpperCase() === publicId.toUpperCase()
    ) as any;
    if (!visitor) return null;
    if (visitor.verified_at) return { visitor, alreadyVerified: true };
    visitor.verified_at = new Date().toISOString();
    visitor.verified_by = verifiedBy;
    return { visitor, alreadyVerified: false };
  }

  async getOnboarderOverview(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('get_onboarder_overview', { p_edition_slug: editionSlug });
      if (error) throw new Error(`Database error loading onboarder overview: ${error.message}`);
      return data;
    }
    const teams = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug) as any[];
    const visitors = (((mockStorage as any).visitors || []) as any[]).filter((visitor) => visitor.edition_slug === editionSlug);
    const paidVisitors = visitors.filter((visitor) => visitor.payment_status === 'paid');
    const totalFor = (method?: 'cash' | 'upi') => paidVisitors.filter((visitor) => !method || visitor.payment_method === method).reduce((total, visitor) => total + Number(visitor.fee || 0), 0);
    return {
      squads: { total: teams.length, confirmed: teams.filter((team) => ['confirmed', 'checked_in'].includes(team.status)).length, pending: teams.filter((team) => team.status === 'pending_payment').length },
      visitors: { total: visitors.length, paid: paidVisitors.length },
      collections: { cash: totalFor('cash'), upi: totalFor('upi') },
      recentSquads: [...teams].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5).map((team) => ({ public_id: team.public_id || team.id, team_name: team.team_name, status: team.status, created_at: team.created_at })),
      recentVisitors: [...visitors].sort((a, b) => String(b.checked_in_at).localeCompare(String(a.checked_in_at))).slice(0, 5).map((visitor) => ({ public_id: visitor.public_id || visitor.id, full_name: visitor.full_name, payment_status: visitor.payment_status, checked_in_at: visitor.checked_in_at })),
    };
  }
}
