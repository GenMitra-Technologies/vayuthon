import {
  confirmGatewayPayment,
  confirmOnSitePayment,
  PaymentCaptureRejected,
  type PaymentCapture,
} from '../payment-capture.ts';
import { REGISTRATION_PLANS } from '../../../../shared/registration-plans.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

let mockInvoiceSequence = 0;

function assignMockInvoiceNumber(payment: Record<string, unknown>) {
  if (payment.invoice_number || payment.edition_slug !== '2026' || !(Number(payment.amount) > 0)) return;
  mockInvoiceSequence += 1;
  payment.invoice_number = `GMI-VAYU-26-${String(mockInvoiceSequence).padStart(8, '0')}`;
}

export type GatewayRefund = {
  provider: 'cashfree' | 'razorpay';
  orderId: string;
  refundId?: string;
  amountSubunits?: number;
  currency?: string;
};

function reconcileMockRefundedBalance(teamId: string) {
  const payments = mockStorage.payments.filter((payment: any) => payment.team_id === teamId) as any[];
  if (!payments.some((payment) => payment.refunded_subunits > 0)) return;
  const team = mockStorage.teams.find((row: any) => row.id === teamId) as any;
  if (team) {
    team.amount_paid = payments.reduce((total, payment) => payment.status === 'success'
      ? total + payment.amount_subunits - (payment.refunded_subunits ?? 0)
      : total, 0) / 100;
  }
}

export class PaymentsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'markPaymentFailed'>;

  constructor(
    connection: PaymentsService['connection'],
    db: PaymentsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async markPaymentSuccess(params: PaymentCapture) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) return confirmGatewayPayment(this.connection.client, params);

    const { orderId, paymentId, signature, capturedAmountSubunits, capturedCurrency } = params;
    // In-memory simulation
    const pay = mockStorage.payments.find((p) => (p as any).order_id === orderId) as any;
    if (!pay) throw new Error(`Payment order not found: ${orderId}`);

    if (pay.status === 'success') {
      return { success: true, duplicate: true, teamId: pay.team_id };
    }
    if (pay.status === 'refunded') {
      throw new PaymentCaptureRejected('Cannot transition payment from a terminal status.');
    }
    if (capturedAmountSubunits !== undefined && capturedAmountSubunits !== pay.amount_subunits && pay.amount_subunits !== undefined) {
      throw new PaymentCaptureRejected('Amount mismatch for this payment.');
    }
    if (capturedCurrency !== undefined && capturedCurrency.toUpperCase() !== (pay.currency || 'INR').toUpperCase()) {
      throw new PaymentCaptureRejected('Currency mismatch for this payment.');
    }

    assignMockInvoiceNumber(pay);
    pay.status = 'success';
    pay.payment_id = paymentId;
    pay.signature = signature;
    pay.verified_at = new Date().toISOString();
    const team = mockStorage.teams.find((t) => (t as any).id === pay.team_id) as any;
    if (team) { if (team.status !== 'checked_in') team.status = 'confirmed'; team.amount_paid = pay.amount; }
    reconcileMockRefundedBalance(pay.team_id);
    const redemption = mockStorage.couponRedemptions.find((r: any) => r.payment_order_id === orderId && r.status === 'reserved') as any;
    if (redemption) { redemption.status = 'redeemed'; redemption.redeemed_at = new Date().toISOString(); }

    return { success: true, duplicate: false, teamId: pay.team_id };
  }

  async reserveDiscountCoupon(params: { editionSlug: string; code: string; email: string; teamName: string; orderId: string; originalAmount: number; teamId?: string }) {
    this.connection.assertCanExecute();

    // SECURITY FIX #3: Validate numeric inputs before processing
    if (!Number.isFinite(params.originalAmount) || params.originalAmount < 0) {
      throw new Error('Invalid original amount for coupon reservation');
    }

    if (this.connection.isLive && this.connection.client) {
      // SECURITY FIX #3: Database-level atomicity via stored procedure
      // The stored procedure handles coupon availability check and reservation atomically
      const { data, error } = await this.connection.client.rpc('reserve_discount_coupon', {
        p_edition_slug: params.editionSlug, p_code: params.code, p_email: params.email,
        p_team_name: params.teamName, p_order_id: params.orderId, p_original_amount: params.originalAmount,
        p_team_id: params.teamId || null, p_coupon_id: null,
      });
      if (error) throw new Error(error.message);

      // SECURITY FIX #1: Validate returned amounts are finite
      if (data && typeof data === 'object') {
        const discountAmt = Number((data as any).discountAmount);
        const finalAmt = Number((data as any).finalAmount);

        if (!Number.isFinite(discountAmt) || !Number.isFinite(finalAmt)) {
          throw new Error('Invalid discount calculation returned from database');
        }

        if (finalAmt < 0) {
          throw new Error('Coupon discount cannot make amount negative');
        }
      }

      return data as any;
    }
    const coupon = (mockStorage.discountCoupons as any[]).find(c => c.edition_slug === params.editionSlug && c.code === params.code.trim().toUpperCase() && c.is_active);
    if (!coupon) throw new Error('Coupon code is invalid or unavailable.');
    if (coupon.starts_at && Date.parse(coupon.starts_at) > Date.now()) throw new Error('This coupon is not active yet.');
    if (coupon.expires_at && Date.parse(coupon.expires_at) <= Date.now()) throw new Error('This coupon has expired.');
    if (coupon.eligibility === 'email' && coupon.eligible_email.toLowerCase() !== params.email.toLowerCase()) throw new Error('This coupon is not eligible for this captain email.');
    if (coupon.eligibility === 'team' && coupon.eligible_team_id !== params.teamId) throw new Error('This coupon is not eligible for this squad.');
    for (const r of mockStorage.couponRedemptions as any[]) if (r.coupon_id === coupon.id && r.status === 'reserved' && Date.parse(r.reserved_at) <= Date.now() - 30 * 60 * 1000) r.status = 'released';
    const uses = (mockStorage.couponRedemptions as any[]).filter(r => r.coupon_id === coupon.id && ['reserved', 'redeemed'].includes(r.status));
    if (coupon.max_redemptions && uses.length >= coupon.max_redemptions) throw new Error('This coupon has reached its redemption limit.');
    const discountAmount = Math.min(params.originalAmount, coupon.discount_type === 'fixed' ? Number(coupon.discount_value) : Math.round(params.originalAmount * Number(coupon.discount_value) / 100 * 100) / 100);
    const result = { couponId: coupon.id, code: coupon.code, discountAmount, finalAmount: Math.max(0, params.originalAmount - discountAmount) };
    (mockStorage.couponRedemptions as any[]).push({ coupon_id: coupon.id, team_id: params.teamId || null, payment_order_id: params.orderId, captain_email: params.email.toLowerCase(), original_amount: params.originalAmount, discount_amount: discountAmount, final_amount: result.finalAmount, status: 'reserved' });
    return result;
  }

  async attachDiscountReservationToPayment(reservationId: string, orderId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('discount_coupon_redemptions').update({ payment_order_id: orderId }).eq('payment_order_id', reservationId).eq('status', 'reserved');
      if (error) throw new Error(error.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) record.payment_order_id = orderId;
    }
  }

  async attachDiscountReservationToTeam(reservationId: string, teamId: string, email: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.rpc('attach_discount_coupon_reservation', { p_reservation_id: reservationId, p_team_id: teamId, p_order_id: reservationId });
      if (error) throw new Error(error.message);
      const { error: emailError } = await this.connection.client.from('discount_coupon_redemptions').update({ captain_email: email.toLowerCase() }).eq('payment_order_id', reservationId);
      if (emailError) throw new Error(emailError.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) { record.team_id = teamId; record.captain_email = email.toLowerCase(); }
    }
  }

  async finalizeFreeDiscountReservation(reservationId: string, teamId: string, email: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('discount_coupon_redemptions').update({ team_id: teamId, captain_email: email.toLowerCase(), status: 'redeemed', redeemed_at: new Date().toISOString() }).eq('payment_order_id', reservationId).eq('status', 'reserved');
      if (error) throw new Error(error.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) { record.team_id = teamId; record.captain_email = email.toLowerCase(); record.status = 'redeemed'; record.redeemed_at = new Date().toISOString(); }
    }
  }

  async releaseDiscountReservation(orderId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) { const { error } = await this.connection.client.from('discount_coupon_redemptions').update({ status: 'released', released_at: new Date().toISOString() }).eq('payment_order_id', orderId).eq('status', 'reserved'); if (error) throw new Error(error.message); }
    else { const r = (mockStorage.couponRedemptions as any[]).find(x => x.payment_order_id === orderId && x.status === 'reserved'); if (r) { r.status = 'released'; r.released_at = new Date().toISOString(); } }
  }

  async getDiscountReservationForTeam(teamId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('discount_coupon_redemptions').select('payment_order_id').eq('team_id', teamId).in('status', ['reserved', 'redeemed']).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return (mockStorage.couponRedemptions as any[]).find(r => r.team_id === teamId && ['reserved', 'redeemed'].includes(r.status)) || null;
  }

  async cloneDiscountReservationForPayment(teamId: string, previousOrderId: string, orderId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('discount_coupon_redemptions').select('coupon_id,captain_email,original_amount,discount_amount,final_amount').eq('payment_order_id', previousOrderId).eq('team_id', teamId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return;
      const { error: insertError } = await this.connection.client.from('discount_coupon_redemptions').insert({ ...data, team_id: teamId, payment_order_id: orderId, status: 'reserved', reserved_at: new Date().toISOString(), redeemed_at: null, released_at: null });
      if (insertError) throw new Error(insertError.message);
    } else {
      const original = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === previousOrderId && r.team_id === teamId);
      if (original) (mockStorage.couponRedemptions as any[]).push({ ...original, payment_order_id: orderId, status: 'reserved', reserved_at: new Date().toISOString(), redeemed_at: null, released_at: null });
    }
  }

  async listDiscountCoupons(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('discount_coupons').select('*, discount_coupon_redemptions(status)').eq('edition_slug', editionSlug).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return (mockStorage.discountCoupons as any[]).filter(c => c.edition_slug === editionSlug).map(c => ({ ...c, discount_coupon_redemptions: (mockStorage.couponRedemptions as any[]).filter(r => r.coupon_id === c.id) }));
  }

  async saveDiscountCoupon(input: Record<string, any>, actorId?: string) {
    this.connection.assertCanExecute();
    const record = { ...input, code: String(input.code).trim().toUpperCase(), eligible_email: input.eligibility === 'email' ? String(input.eligible_email).trim().toLowerCase() : null, eligible_team_id: input.eligibility === 'team' ? input.eligible_team_id : null, created_by: actorId || null };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('discount_coupons').insert(record).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const coupon = { id: crypto.randomUUID(), ...record, created_at: new Date().toISOString() };
    (mockStorage.discountCoupons as any[]).push(coupon);
    return coupon;
  }

  async toggleDiscountCoupon(id: string, active: boolean) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('discount_coupons').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const coupon = (mockStorage.discountCoupons as any[]).find(c => c.id === id);
    if (!coupon) throw new Error('Coupon not found');
    coupon.is_active = active;
    return coupon;
  }

  async getPayment(orderId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();
      if (error) throw new Error(`Database error looking up payment: ${error.message}`);
      return data;
    }
    return mockStorage.payments.find((p) => (p as any).order_id === orderId) || null;
  }

  async createPaymentAttempt(params: {
    teamId: string;
    editionSlug: string;
    provider: 'razorpay' | 'cashfree';
    orderId: string;
    amount: number;
    amountSubunits: number;
    currency: string;
    receipt: string;
  }) {
    this.connection.assertCanExecute();
    const record = {
      team_id: params.teamId,
      edition_slug: params.editionSlug,
      provider: params.provider,
      order_id: params.orderId,
      amount: params.amount,
      amount_subunits: params.amountSubunits,
      currency: params.currency,
      status: 'created',
      receipt: params.receipt,
    };

    const nowIso = new Date().toISOString();
    if (this.connection.isLive && this.connection.client) {
      await this.connection.client.from('teams').update({ checkout_started_at: nowIso }).eq('id', params.teamId);
      const { data, error } = await this.connection.client
        .from('payments')
        .insert(record)
        .select('id, team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt, created_at')
        .single();
      if (error) throw new Error(`Database error recording payment attempt: ${error.message}`);
      return data;
    }

    const matchedTeam = mockStorage.teams.find((t: any) => t.id === params.teamId);
    if (matchedTeam) {
      (matchedTeam as any).checkout_started_at = nowIso;
    }

    const payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...record,
      ...(matchedTeam ? {
        registration_plan: matchedTeam.registration_plan || matchedTeam.registration_plan_id || null,
        original_amount: matchedTeam.original_price ?? params.amount,
        discount_amount: matchedTeam.coupon_discount ?? 0,
      } : {}),
      ...(matchedTeam?.spot_registration_surcharge == null ? {} : { spot_registration_surcharge: matchedTeam.spot_registration_surcharge }),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mockStorage.payments.push(payment);
    return payment;
  }

  async createHelpdeskPaymentLink(params: { tokenHash: string; teamId: string; orderId: string; createdBy: string; expiresAt: string }) {
    this.connection.assertCanExecute();
    const record = { token_hash: params.tokenHash, team_id: params.teamId, order_id: params.orderId, created_by: params.createdBy, expires_at: params.expiresAt };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('helpdesk_payment_links').insert(record).select('id, team_id, order_id, expires_at, created_at').single();
      if (error) throw new Error(`Unable to save payment link: ${error.message}`);
      return data;
    }
    const links = ((mockStorage as any).helpdeskPaymentLinks ||= []);
    const link = { id: crypto.randomUUID(), ...record, revoked_at: null, created_at: new Date().toISOString() };
    links.push(link);
    return link;
  }

  async getHelpdeskPaymentLink(tokenHash: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('helpdesk_payment_links')
        .select('id, team_id, order_id, expires_at, revoked_at').eq('token_hash', tokenHash).maybeSingle();
      if (error) throw new Error(`Unable to look up payment link: ${error.message}`);
      return data;
    }
    return (((mockStorage as any).helpdeskPaymentLinks || []) as any[]).find((link) => link.token_hash === tokenHash) || null;
  }

  async searchHelpdeskSquads(query: string, editionSlug: string, limit = 25) {
    this.connection.assertCanExecute();
    const clean = query.trim();
    if (this.connection.isLive && this.connection.client) {
      let builder = this.connection.client.from('teams').select(
        'id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, status, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, created_at, participants(id, name, email, phone, is_captain), payments(order_id, provider, amount, amount_subunits, currency, status, receipt, verified_at, created_at, collection_method, collection_reference)'
      ).eq('edition_slug', editionSlug);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean)) builder = builder.eq('id', clean);
      else if (/^VAYU\d{2}-SQ-\d+$/i.test(clean)) builder = builder.ilike('public_id', clean);
      else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) builder = builder.ilike('captain_email', clean);
      else if (/^[+\d\s()-]{7,20}$/.test(clean)) builder = builder.eq('captain_phone', clean.replace(/\D/g, ''));
      else {
        const safe = clean.replace(/[%,()\\]/g, '').slice(0, 80);
        builder = builder.ilike('team_name', `%${safe}%`);
      }
      const { data, error } = await builder.order('created_at', { ascending: false }).limit(limit);
      if (error) throw new Error(`Unable to search squads: ${error.message}`);
      return (data || []).map((team: any) => ({ ...team, payments: [...(team.payments || [])].sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) }));
    }
    const normalized = clean.toLowerCase();
    return (mockStorage.teams as any[]).filter((team) => team.edition_slug === editionSlug && (
      String(team.public_id || '').toLowerCase() === normalized ||
      String(team.team_name || '').toLowerCase().includes(normalized) ||
      String(team.captain_email || '').toLowerCase().includes(normalized) ||
      String(team.captain_phone || '').replace(/\D/g, '').includes(clean.replace(/\D/g, ''))
    )).slice(0, limit).map((team) => ({
      ...team,
      participants: (mockStorage.participants as any[]).filter((participant) => participant.team_id === team.id).map((participant) => ({ id: participant.id, name: participant.name, email: participant.email, phone: participant.phone, is_captain: participant.is_captain })),
      payments: (mockStorage.payments as any[]).filter((payment) => payment.team_id === team.id).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
    }));
  }

  async listHelpdeskLeads(editionSlug: string, query = '', limit = 25, page = 1) {
    this.connection.assertCanExecute();
    const clean = query.trim().replace(/[%,()\\]/g, '').slice(0, 80);
    if (this.connection.isLive && this.connection.client) {
      const pageSize = Math.max(1, Math.min(limit, 100));
      const start = (Math.max(1, page) - 1) * pageSize;
      const accountLimit = Math.min(10000, start + pageSize + 1);
      let profileQuery = this.connection.client.from('profiles').select('id, full_name, email, phone, role, organization, created_at').in('role', ['participant', 'captain']);
      if (clean.length >= 2) profileQuery = profileQuery.or(`full_name.ilike.%${clean}%,email.ilike.%${clean}%,phone.ilike.%${clean}%,organization.ilike.%${clean}%`);
      const { data: profiles, error: profileError } = await profileQuery.order('created_at', { ascending: false }).limit(accountLimit);
      if (profileError) throw new Error(`Unable to load user accounts: ${profileError.message}`);
      const profileIds = (profiles || []).map((profile: any) => profile.id);
      const userLeadById = new Map<string, any>();
      if (profileIds.length) {
        const { data: userLeads, error: userLeadError } = await this.connection.client.from('helpdesk_user_leads').select('user_id, stage, next_follow_up_at, notes, updated_at').in('user_id', profileIds);
        // The feature migration may not have reached every environment yet.
        // In that case keep account browsing available; saving will report the
        // migration requirement explicitly via the write endpoint.
        if (userLeadError && !/helpdesk_user_leads.*schema cache|could not find the table/i.test(userLeadError.message)) throw new Error(`Unable to load user lead details: ${userLeadError.message}`);
        for (const item of userLeads || []) userLeadById.set(item.user_id, item);
      }
      let teamQuery = this.connection.client.from('teams').select(
        'id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, captain_user_id, status, registration_plan, created_at, participants(id, name, email, phone, is_captain, user_id)'
      ).eq('edition_slug', editionSlug).in('status', ['draft', 'pending_payment', 'waitlisted']);
      if (clean.length >= 2) teamQuery = teamQuery.or(`team_name.ilike.%${clean}%,captain_name.ilike.%${clean}%,captain_email.ilike.%${clean}%,captain_phone.ilike.%${clean}%`);
      const [teamResult, captainTeamResult, participantResult] = await Promise.all([
        teamQuery.order('created_at', { ascending: false }).limit(accountLimit),
        teamQuery.limit(accountLimit),
        profileIds.length ? this.connection.client.from('participants').select('id, team_id, name, email, phone, is_captain, user_id, teams!inner(id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, captain_user_id, status, registration_plan, created_at)').eq('edition_slug', editionSlug).in('user_id', profileIds).limit(accountLimit) : Promise.resolve({ data: [], error: null }),
      ]);
      if (teamResult.error) throw new Error(`Unable to load squads: ${teamResult.error.message}`);
      if (captainTeamResult.error) throw new Error(`Unable to match captain accounts: ${captainTeamResult.error.message}`);
      if (participantResult.error) throw new Error(`Unable to match participant accounts: ${participantResult.error.message}`);
      const teamsById = new Map<string, any>();
      for (const team of [...(teamResult.data || []), ...(captainTeamResult.data || [])]) teamsById.set(team.id, team);
      const userTeams = new Map<string, any[]>();
      for (const participant of participantResult.data || []) {
        const team = participant.teams as any;
        if (!team || team.edition_slug !== editionSlug || !['draft', 'pending_payment', 'waitlisted'].includes(team.status)) continue;
        const members = userTeams.get(participant.user_id) || [];
        members.push({ id: participant.id, name: participant.name, email: participant.email, phone: participant.phone, is_captain: participant.is_captain, team });
        userTeams.set(participant.user_id, members);
        teamsById.set(team.id, team);
      }
      const ids = [...teamsById.keys()];
      const notesByTeam = new Map<string, any>();
      if (ids.length) {
        const { data: notes, error: notesError } = await this.connection.client.from('helpdesk_leads').select('team_id, stage, next_follow_up_at, updated_at').in('team_id', ids);
        if (notesError) throw new Error(`Unable to load lead details: ${notesError.message}`);
        for (const note of notes || []) notesByTeam.set(note.team_id, note);
      }
      const teamRecords = [...teamsById.values()].map((team: any) => ({ ...team, account_type: 'squad', account_id: team.id, display_name: team.captain_name, account_email: team.captain_email, account_phone: team.captain_phone, lead: notesByTeam.get(team.id) || null, notes: notesByTeam.get(team.id)?.notes || [] }));
      const profileRecords = (profiles || []).map((profile: any) => {
        const linkedTeams = [...new Map([
          ...(userTeams.get(profile.id) || []).map((member: any) => [member.team.id, member.team] as const),
          ...[...teamsById.values()].filter((team: any) => team.captain_user_id === profile.id).map((team: any) => [team.id, team] as const),
        ]).values()];
        const userLead = userLeadById.get(profile.id);
        return { id: `user:${profile.id}`, account_id: profile.id, account_type: 'user', user_id: profile.id, captain_name: profile.full_name, captain_email: profile.email, captain_phone: profile.phone, organization: profile.organization, user_role: profile.role, created_at: profile.created_at, status: 'user_account', team_name: linkedTeams.map((team: any) => team.team_name).filter(Boolean).join(', ') || 'No squad linked', public_id: linkedTeams[0]?.public_id || null, squad_status: linkedTeams[0]?.status || null, participants: (userTeams.get(profile.id) || []).map(({ team: _team, ...member }: any) => member), linked_teams: linkedTeams, lead: userLead || linkedTeams.map((team: any) => notesByTeam.get(team.id)).find(Boolean) || null, notes: userLead?.notes || (linkedTeams.map((team: any) => notesByTeam.get(team.id)?.notes).find(Array.isArray)) || [] };
      });
      const records = [...profileRecords, ...teamRecords];
      const deduped = new Map<string, any>();
      for (const item of records) deduped.set(`${item.account_type}:${item.account_id}`, item);
      const ordered = [...deduped.values()].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      const total = ordered.length;
      return { leads: ordered.slice(start, start + pageSize), total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
    }
    const normalized = clean.toLowerCase();
    const teams = (mockStorage.teams as any[]).filter((team) => team.edition_slug === editionSlug && ['draft', 'pending_payment', 'waitlisted'].includes(String(team.status)) && (!normalized || [team.team_name, team.captain_name, team.captain_email, team.captain_phone].some((v) => String(v || '').toLowerCase().includes(normalized)))).slice(0, limit).map((team) => ({
      ...team,
      account_id: team.id,
      account_type: 'squad',
      display_name: team.captain_name,
      account_email: team.captain_email,
      account_phone: team.captain_phone,
      participants: (mockStorage.participants as any[]).filter((participant) => participant.team_id === team.id).map((participant) => ({ id: participant.id, name: participant.name, email: participant.email, phone: participant.phone, is_captain: participant.is_captain })),
      lead: (((mockStorage as any).helpdeskLeadNotes || []) as any[]).find((record) => record.team_id === team.id) || null,
    }));
    const profiles = ((mockStorage as any).profiles || []) as any[];
    const userLeadNotes = ((mockStorage as any).helpdeskUserLeadNotes || []) as any[];
    const users = profiles.filter((profile) => ['participant', 'captain'].includes(profile.role) && (!normalized || [profile.full_name, profile.email, profile.phone, profile.organization].some((v) => String(v || '').toLowerCase().includes(normalized)))).map((profile) => {
      const linked = (mockStorage.participants as any[]).filter((member) => member.user_id === profile.id && member.edition_slug === editionSlug).map((member) => ({ ...member, team: teams.find((team) => team.id === member.team_id) || (mockStorage.teams as any[]).find((team) => team.id === member.team_id) }));
      const captainTeams = (mockStorage.teams as any[]).filter((team) => team.edition_slug === editionSlug && ['draft', 'pending_payment', 'waitlisted'].includes(String(team.status)) && team.captain_user_id === profile.id);
      const squads = [...new Map([...linked.map((member) => [member.team?.id, member.team] as const), ...captainTeams.map((team) => [team.id, team] as const)].filter(([id]) => Boolean(id))).values()];
      const lead = squads.map((team) => ((mockStorage as any).helpdeskLeadNotes || []).find((record: any) => record.team_id === team.id)).find(Boolean) || null;
      const userLead = userLeadNotes.find((item) => item.user_id === profile.id);
      return { id: `user:${profile.id}`, account_id: profile.id, account_type: 'user', user_id: profile.id, captain_name: profile.full_name, captain_email: profile.email, captain_phone: profile.phone, organization: profile.organization, user_role: profile.role, created_at: profile.created_at, status: 'user_account', team_name: squads.map((team: any) => team.team_name).filter(Boolean).join(', ') || 'No squad linked', public_id: squads[0]?.public_id || null, squad_status: squads[0]?.status || null, participants: linked.map((member) => ({ id: member.id, name: member.name, email: member.email, phone: member.phone, is_captain: member.is_captain })), linked_teams: squads, lead: userLead || lead, notes: userLead?.notes || lead?.notes || [] };
    });
    const combined = [...users, ...teams].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const total = combined.length;
    const pageSize = Math.max(1, Math.min(limit, 100));
    const start = (Math.max(1, page) - 1) * pageSize;
    return { leads: combined.slice(start, start + pageSize), total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async updateHelpdeskLead(teamId: string, actorId: string, input: { stage: string; nextFollowUpAt: string | null; note?: string }) {
    this.connection.assertCanExecute();
    const stamp = new Date().toISOString();
    const note = input.note?.trim();
    if (this.connection.isLive && this.connection.client) {
      const { data: existing, error: readError } = await this.connection.client.from('helpdesk_leads').select('notes').eq('team_id', teamId).maybeSingle();
      if (readError) throw new Error(`Unable to load lead notes: ${readError.message}`);
      const notes = Array.isArray(existing?.notes) ? existing.notes : [];
      if (note) notes.push({ id: crypto.randomUUID(), note, author_id: actorId, created_at: stamp });
      const { data, error } = await this.connection.client.from('helpdesk_leads').upsert({ team_id: teamId, stage: input.stage, next_follow_up_at: input.nextFollowUpAt, notes, updated_by: actorId, updated_at: stamp }, { onConflict: 'team_id' }).select('team_id, stage, next_follow_up_at, notes, updated_at').single();
      if (error) throw new Error(/helpdesk_user_leads.*schema cache|could not find the table/i.test(error.message) ? 'Lead tracking is not enabled in the database yet. Apply migration 20261202120000_helpdesk_leads.sql, then retry.' : `Unable to save lead details: ${error.message}`);
      return data;
    }
    const leads = ((mockStorage as any).helpdeskLeadNotes ||= []) as any[];
    let lead = leads.find((record) => record.team_id === teamId);
    if (!lead) { lead = { team_id: teamId, notes: [] }; leads.push(lead); }
    lead.stage = input.stage;
    lead.next_follow_up_at = input.nextFollowUpAt;
    lead.updated_by = actorId;
    lead.updated_at = stamp;
    if (note) lead.notes.push({ id: crypto.randomUUID(), note, author_id: actorId, created_at: stamp });
    return lead;
  }

  async updateHelpdeskUserLead(userId: string, actorId: string, input: { stage: string; nextFollowUpAt: string | null; note?: string }) {
    this.connection.assertCanExecute();
    const stamp = new Date().toISOString();
    const note = input.note?.trim();
    if (this.connection.isLive && this.connection.client) {
      const { data: profile, error: profileError } = await this.connection.client.from('profiles').select('id').eq('id', userId).in('role', ['participant', 'captain']).maybeSingle();
      if (profileError) throw new Error(`Unable to verify user account: ${profileError.message}`);
      if (!profile) throw new Error('Participant or captain account not found.');
      const { data: existing, error: readError } = await this.connection.client.from('helpdesk_user_leads').select('notes').eq('user_id', userId).maybeSingle();
      if (readError) throw new Error(`Unable to load lead notes: ${readError.message}`);
      const notes = Array.isArray(existing?.notes) ? existing.notes : [];
      if (note) notes.push({ id: crypto.randomUUID(), note, author_id: actorId, created_at: stamp });
      const { data, error } = await this.connection.client.from('helpdesk_user_leads').upsert({ user_id: userId, stage: input.stage, next_follow_up_at: input.nextFollowUpAt, notes, updated_by: actorId, updated_at: stamp }, { onConflict: 'user_id' }).select('user_id, stage, next_follow_up_at, notes, updated_at').single();
      if (error) throw new Error(`Unable to save lead details: ${error.message}`);
      return data;
    }
    const leads = ((mockStorage as any).helpdeskUserLeadNotes ||= []) as any[];
    let lead = leads.find((record) => record.user_id === userId);
    if (!lead) { lead = { user_id: userId, notes: [] }; leads.push(lead); }
    lead.stage = input.stage; lead.next_follow_up_at = input.nextFollowUpAt; lead.updated_by = actorId; lead.updated_at = stamp;
    if (note) lead.notes.push({ id: crypto.randomUUID(), note, author_id: actorId, created_at: stamp });
    return lead;
  }

  async confirmCashPayment(orderId: string, confirmedBy: string, method: 'cash' | 'upi' = 'cash', reference?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) return confirmOnSitePayment(this.connection.client, orderId, confirmedBy, method, reference);

    const payment = mockStorage.payments.find((item: any) => item.order_id === orderId) as any;
    if (!payment) throw new Error('Cash payment record was not found.');
    if (payment.provider !== 'cash_on_site') throw new Error('Only on-site cash payments can be confirmed here.');
    if (payment.status === 'success') return { success: true, duplicate: true, teamId: payment.team_id };
    if (!['created', 'processing'].includes(payment.status)) throw new Error('This payment can no longer be confirmed.');
    const team = mockStorage.teams.find((item: any) => item.id === payment.team_id) as any;
    if (!team) throw new Error('Payment squad was not found.');
    assignMockInvoiceNumber(payment);
    payment.status = 'success';
    payment.payment_id = reference || `cash_received_${confirmedBy}`;
    payment.collection_method = method;
    payment.collection_reference = reference || null;
    payment.verified_at = new Date().toISOString();
    if (payment.upgrade_for_plan === 'team_pass_meals') {
      team.registration_plan = 'team_pass_meals';
      team.registration_plan_id = 'team_pass_meals';
      team.original_price = team.spot_team_pass_meals_price ?? REGISTRATION_PLANS.team_pass_meals.price;
      team.coupon_discount = 0;
      team.amount_paid = team.original_price;
    } else {
      if (team.status !== 'checked_in') team.status = 'confirmed';
      team.amount_paid = payment.amount;
    }
    reconcileMockRefundedBalance(payment.team_id);
    return { success: true, duplicate: false, teamId: payment.team_id, plan: payment.upgrade_for_plan };
  }

  async findPaymentCollection(query: string) {
    this.connection.assertCanExecute();
    const id = query.trim();
    const isPublicId = /^VAYU\d{2}-SQ-\d+$/i.test(id);
    const isUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
    if (!isPublicId && !isUuid) return null;
    const pendingUpgrade = (payment: Record<string, unknown>) =>
      payment.upgrade_for_plan === 'team_pass_meals' &&
      (payment.status === 'created' || payment.status === 'processing');
    const activePayment = (payment: Record<string, unknown>) =>
      payment.upgrade_for_plan !== 'team_pass_meals' || payment.status !== 'cancelled';
    const rankPayments = (first: Record<string, unknown>, second: Record<string, unknown>) =>
      Number(pendingUpgrade(second)) - Number(pendingUpgrade(first)) ||
      String(second.created_at ?? '').localeCompare(String(first.created_at ?? ''));

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('teams')
        .select('id, public_id, team_name, captain_name, captain_phone, status, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, payments(order_id, amount, status, provider, receipt, upgrade_for_plan, created_at)')
        .eq(isPublicId ? 'public_id' : 'id', isPublicId ? id.toUpperCase() : id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (data) data.payments = data.payments.filter(activePayment).sort(rankPayments);
      return data;
    }
    const team = mockStorage.teams.find((candidate) => isPublicId
      ? candidate.public_id === id.toUpperCase()
      : candidate.id === id.toLowerCase());
    if (!team) return null;
    const payments = mockStorage.payments.filter((payment) => payment.team_id === team.id && activePayment(payment)).sort(rankPayments);
    return {
      id: team.id,
      public_id: team.public_id,
      team_name: team.team_name,
      captain_name: team.captain_name,
      captain_phone: team.captain_phone,
      status: team.status,
      registration_plan: team.registration_plan || team.registration_plan_id,
      registration_plan_id: team.registration_plan_id,
      original_price: team.original_price,
      amount_paid: team.amount_paid,
      payments,
    };
  }

  async recordGatewayRefund(refund: GatewayRefund): Promise<{ duplicate: boolean; paymentStatus: string } | null> {
    this.connection.assertCanExecute();
    const { provider, orderId, refundId, amountSubunits, currency } = refund;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('record_gateway_refund', {
        p_provider: provider,
        p_order_id: orderId,
        p_refund_id: refundId ?? null,
        p_amount_subunits: amountSubunits ?? null,
        p_currency: currency ?? null,
      });
      if (error?.code === 'P2201') throw new PaymentCaptureRejected(error.message);
      if (error) throw new Error(error.message);
      return data;
    }

    const payment = mockStorage.payments.find((p: any) => p.order_id === orderId && p.provider === provider) as any;
    if (!payment) return null;
    if (amountSubunits !== undefined && (amountSubunits <= 0 || amountSubunits > payment.amount_subunits
      || !refundId || currency?.toUpperCase() !== payment.currency.toUpperCase())) {
      throw new PaymentCaptureRejected('Invalid refund amount, currency or reference.');
    }
    const key = refundId ? `${provider}:${refundId}` : null;
    if (payment.status === 'refunded' || (key && mockStorage.gatewayRefundIds.has(key))) {
      return { duplicate: true, paymentStatus: payment.status };
    }
    const total = amountSubunits === undefined
      ? payment.amount_subunits
      : (payment.refunded_subunits ?? 0) + amountSubunits;
    if (total > payment.amount_subunits) throw new PaymentCaptureRejected('Refund total exceeds the payment amount.');
    if (key) mockStorage.gatewayRefundIds.add(key);
    payment.refunded_subunits = total;
    if (total === payment.amount_subunits) payment.status = 'refunded';
    reconcileMockRefundedBalance(payment.team_id);
    return { duplicate: false, paymentStatus: payment.status };
  }

  async markPaymentFailed(orderId: string): Promise<{
    processed: boolean;
    ignored: boolean;
    attemptStatus: string;
    paymentStatus: string;
    currentStatus: string;
    reason?: string;
  }> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data: payment, error: fetchErr } = await this.connection.client
        .from('payments')
        .select('status, team_id')
        .eq('order_id', orderId)
        .maybeSingle();

      if (fetchErr) throw new Error(`Database error looking up payment: ${fetchErr.message}`);
      if (!payment) throw new Error(`Payment order not found: ${orderId}`);

      // If already succeeded or refunded, do not downgrade: stale failure event is safely ignored
      if (payment.status === 'success' || payment.status === 'refunded') {
        return {
          processed: false,
          ignored: true,
          attemptStatus: 'failed',
          paymentStatus: payment.status,
          currentStatus: payment.status,
          reason: 'stale_failure_ignored',
        };
      }

      // In payment gateways, payment.failed indicates an individual failed attempt on an order.
      // We update the order status to 'processing' to record the active attempt while keeping
      // the order open for legitimate retries without prematurely triggering PostgreSQL terminal locking.
      const { error: updateErr } = await this.connection.client
        .from('payments')
        .update({ status: 'processing', updated_at: new Date().toISOString() })
        .eq('order_id', orderId)
        .in('status', ['created', 'processing']);

      if (updateErr) throw new Error(`Failed to update payment status: ${updateErr.message}`);

      return {
        processed: true,
        ignored: false,
        attemptStatus: 'failed',
        paymentStatus: 'processing',
        currentStatus: 'processing',
      };
    }

    const pay = mockStorage.payments.find((p) => (p as any).order_id === orderId) as any;
    if (!pay) throw new Error(`Payment order not found: ${orderId}`);

    if (pay.status === 'success' || pay.status === 'refunded') {
      return {
        processed: false,
        ignored: true,
        attemptStatus: 'failed',
        paymentStatus: pay.status,
        currentStatus: pay.status,
        reason: 'stale_failure_ignored',
      };
    }

    pay.status = 'processing';
    return {
      processed: true,
      ignored: false,
      attemptStatus: 'failed',
      paymentStatus: 'processing',
      currentStatus: 'processing',
    };
  }

  async markPaymentCancelled(orderId: string) {
    return this.db.markPaymentFailed(orderId);
  }
}
