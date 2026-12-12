import { DeskCollectionBlocked } from '../desk-collection.ts';
import { crmMobile } from '../../../../shared/crm-manual-leads.ts';
import { matchManualRegistration } from '../crm-manual-matching.ts';
import { summarizeCrmManagerReport } from '../crm-manager-report.ts';
import { istClock, matchesCrmQueue, type CrmQueue, type CrmContactChannel } from '../../../../shared/crm-follow-up.ts';
import { squadFollowUpStage } from '../registration-follow-up-stage.ts';
import type { RegistrationFollowUpStage } from '../../../../shared/registration-follow-up.ts';
import { currentRegistrationPayments } from '../pending-registration-plan.ts';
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

type CrmLeadInput = {
  stage: string; nextFollowUpAt: string | null; note?: string;
  ownerId?: string | null; followUpTime?: string | null; channel?: CrmContactChannel;
  sourceAccountId?: string; editionSlug?: string; expectedUpdatedAt?: string | null;
};
const crmTrackingColumns = 'stage, next_follow_up_at, follow_up_time, owner_id, updated_at';
const crmStaffRoles = ['helpdesk', 'admin', 'super_admin'];
type CrmTracking = ReturnType<typeof crmFields> & { updated_at: string; notes?: any[] };
type CrmPerson = { id: string; name: string };

function crmFields(input: CrmLeadInput, prior: any) {
  return {
    stage: input.stage,
    next_follow_up_at: input.nextFollowUpAt,
    follow_up_time: input.nextFollowUpAt ? (input.followUpTime === undefined ? prior?.follow_up_time ?? null : input.followUpTime) : null,
    owner_id: input.ownerId === undefined ? prior?.owner_id ?? null : input.ownerId,
  };
}
function crmEntries(input: CrmLeadInput, prior: any, actorId: string, at: string) {
  const fields = crmFields(input, prior);
  const entry = (details: object) => ({ id: crypto.randomUUID(), author_id: actorId, created_at: at, ...details });
  const notes = [];
  if ((prior?.owner_id ?? null) !== fields.owner_id) notes.push(entry({ kind: 'assignment', owner_id: fields.owner_id }));
  if ((prior?.stage ?? 'new') !== fields.stage || (prior?.next_follow_up_at ?? null) !== fields.next_follow_up_at
    || (prior?.follow_up_time?.slice(0, 5) ?? null) !== (fields.follow_up_time?.slice(0, 5) ?? null)) {
    notes.push(entry({ kind: 'follow_up', stage: fields.stage, date: fields.next_follow_up_at, time: fields.follow_up_time }));
  }
  if (input.channel || input.note?.trim()) notes.push(entry({ ...(input.channel ? { kind: 'contact', channel: input.channel, stage: input.stage } : {}), note: input.note?.trim() || '' }));
  return notes;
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
    firstAttempt?: { expectedPlan: string };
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
      if (params.firstAttempt) {
        const { error } = await this.connection.client.rpc('attach_first_registration_payment', {
          p_team_id: params.teamId, p_expected_plan: params.firstAttempt.expectedPlan,
          p_provider: params.provider, p_order_id: params.orderId, p_amount: params.amount,
          p_amount_subunits: params.amountSubunits, p_currency: params.currency, p_receipt: params.receipt,
        });
        if (error) throw new Error(error.message);
        return;
      }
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
    if (params.firstAttempt && (!matchedTeam || matchedTeam.status !== 'pending_payment'
      || Number(matchedTeam.amount_paid ?? 0) !== 0
      || (matchedTeam.registration_plan || matchedTeam.registration_plan_id) !== params.firstAttempt.expectedPlan
      || Number(matchedTeam.original_price) - Number(matchedTeam.coupon_discount || 0) !== params.amount
      || Math.round(params.amount * 100) !== params.amountSubunits
      || currentRegistrationPayments(mockStorage.payments.filter(row => row.team_id === params.teamId)).length > 0)) {
      throw new Error('The squad or checkout changed. Refresh payment details before continuing.');
    }
    if (matchedTeam?.deferred_coupon_reservation_id) {
      const reserved = (mockStorage.couponRedemptions as any[]).find(row =>
        row.team_id === matchedTeam.id && row.payment_order_id === matchedTeam.deferred_coupon_reservation_id
        && row.status === 'reserved' && Number(row.original_amount) === Number(matchedTeam.original_price)
        && Number(row.discount_amount) === Number(matchedTeam.coupon_discount) && Number(row.final_amount) === params.amount
      );
      if (!reserved) throw new Error('Your saved coupon is no longer available. Contact Helpdesk before paying.');
      reserved.payment_order_id = params.orderId;
      reserved.reserved_at = nowIso;
      matchedTeam.deferred_coupon_reservation_id = null;
    }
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

  async prepareExistingSquadCollection(input: { teamId: string; edition: string; actorId: string; plan: string; amountSubunits: number; currency: string; closedOrders: string[] }) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    if (!client) throw new Error('Desk collection requires the payment ledger.');
    const { data, error } = await client.rpc('prepare_existing_squad_collection', {
      p_team_id: input.teamId, p_edition: input.edition, p_actor_id: input.actorId,
      p_plan: input.plan, p_amount_subunits: input.amountSubunits, p_currency: input.currency, p_closed_orders: input.closedOrders,
    });
    if (error) {
      if (error.code === '23514') throw new DeskCollectionBlocked(error.message);
      throw new Error('Could not verify that the desk collection was prepared.');
    }
    return data as { success: boolean; orderId: string; alreadyPrepared?: boolean };
  }

  async searchHelpdeskSquads(query: string, editionSlug: string, limit = 25) {
    this.connection.assertCanExecute();
    const clean = query.trim();
    if (this.connection.isLive && this.connection.client) {
      let builder = this.connection.client.from('teams').select(
        'id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, status, registration_plan, registration_plan_id, public_checkout_deferred, original_price, coupon_discount, amount_paid, checkout_started_at, deferred_coupon_reservation_id, spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price, created_at, participants(id, name, email, phone, is_captain), payments(order_id, provider, amount, amount_subunits, currency, status, receipt, verified_at, created_at, collection_method, collection_reference, plan_change_retired_at, upgrade_for_plan)'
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

  async listHelpdeskLeads(editionSlug: string, query = '', limit = 25, page = 1, registrationStage?: RegistrationFollowUpStage, queue?: CrmQueue, actorId = '') {
    this.connection.assertCanExecute();
    const clean = query.trim().toLowerCase().slice(0, 80);
    let profiles: any[], teams: any[], participants: any[];
    const client = this.connection.isLive ? this.connection.client : null;
    if (client) {
      [profiles, teams, participants] = await Promise.all([
        this.readCrmRows(() => client.from('profiles').select('id, full_name, email, phone, role, organization, created_at').in('role', ['participant', 'captain'])),
        this.readCrmRows(() => client.from('teams').select('id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, captain_user_id, status, registration_plan, created_at, unsubscribed_from_reminders, payments(status, upgrade_for_plan, plan_change_retired_at, created_at)').eq('edition_slug', editionSlug)),
        this.readCrmRows(() => client.from('participants').select('id, team_id, name, email, phone, is_captain, user_id').eq('edition_slug', editionSlug)),
      ]);
    } else {
      profiles = (mockStorage as any).profiles || [];
      teams = (mockStorage.teams as any[]).filter(team => team.edition_slug === editionSlug).map(team => ({ ...team, payments: (mockStorage.payments as any[]).filter(payment => payment.team_id === team.id) }));
      participants = (mockStorage.participants as any[]).filter(member => member.edition_slug === editionSlug);
    }
    let records = selectPendingCrmLeads(profiles, teams, participants, clean)
      .filter(row => !registrationStage || row.registration_stage === registrationStage);
    if (queue) {
      const meta = await this.readCrmTracking(records, false);
      const clock = istClock();
      records = attachCrmLeadNotes(records, meta.teams, meta.users)
        .filter(row => matchesCrmQueue(row.lead, queue, actorId, clock));
    }
    const pageSize = Math.max(1, Math.min(limit, 100));
    const total = records.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const start = (currentPage - 1) * pageSize;
    const pageRows = records.slice(start, start + pageSize);
    const { teams: teamNotes, users: userNotes } = await this.readCrmTracking(pageRows, true);
    const leads = attachCrmLeadNotes(pageRows, teamNotes, userNotes);
    const staffIds = [...new Set<string>(leads.flatMap(row => [row.lead?.owner_id,
      ...row.notes.flatMap((entry: any) => [entry.author_id, entry.owner_id])]).filter((id): id is string =>
      typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))];
    const names = new Map<string, string>();
    if (client) {
      for (let i = 0; i < staffIds.length; i += 100) {
        const { data, error } = await client.from('profiles').select('id, full_name').in('id', staffIds.slice(i, i + 100));
        if (error) throw new Error(error.message);
        for (const row of data || []) if (row.full_name) names.set(row.id, row.full_name);
      }
    }
    return { leads: leads.map(row => ({ ...row, staff_names: Object.fromEntries(
      [row.lead?.owner_id, ...row.notes.flatMap((entry: any) => [entry.author_id, entry.owner_id])]
        .filter(id => names.has(id)).map(id => [id, names.get(id)]),
    ) })), total, totalPages, page: currentPage };
  }

  async createManualCrmLead(editionSlug: string, actorId: string, input: {
    name: string; mobile: string; email: string | null; organization: string | null; collegeId: string | null;
  }) {
    this.connection.assertCanExecute();
    const record = { edition_slug: editionSlug, name: input.name, mobile: input.mobile, email: input.email,
      organization: input.organization, college_id: input.collegeId, created_by: actorId, updated_by: actorId };
    const client = this.connection.isLive ? this.connection.client : null;
    if (client) {
      const { data, error } = await client.from('crm_manual_leads').insert(record).select('id').single();
      if (error?.code === '23505') throw new CrmLeadMoved('A manual lead for this mobile number already exists. Search for the number in Manual leads.');
      if (error) throw error;
      return data;
    }
    const rows = ((mockStorage as any).crmManualLeads ||= []) as any[];
    if (rows.some(row => row.edition_slug === editionSlug && row.mobile === input.mobile)) {
      throw new CrmLeadMoved('A manual lead for this mobile number already exists. Search for the number in Manual leads.');
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    rows.push({ id, ...record, stage: 'new', notes: [], created_at: now, updated_at: now });
    return { id };
  }

  async listManualCrmLeads(editionSlug: string, query: string, limit: number, page: number, queue?: CrmQueue, actorId = '') {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    let rows: any[] = client
      ? await this.readCrmRows(() => client.from('crm_manual_leads')
        .select('id,name,mobile,email,organization,created_at,' + crmTrackingColumns).eq('edition_slug', editionSlug))
      : ((mockStorage as any).crmManualLeads || []).filter((row: any) => row.edition_slug === editionSlug);
    const clean = query.trim().toLowerCase().slice(0, 80);
    const mobile = crmMobile(clean);
    const clock = istClock();
    rows = rows.filter(row => (!clean || [row.name,row.mobile,row.email,row.organization].some(value => String(value || '').toLowerCase().includes(clean))
      || (mobile && row.mobile === mobile)) && (!queue || matchesCrmQueue(row, queue, actorId, clock)));
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(a.id).localeCompare(String(b.id)));
    const size = Math.max(1, Math.min(limit, 100));
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / size));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const visible = rows.slice((currentPage - 1) * size, currentPage * size);
    if (!visible.length) return { leads: [], total, totalPages, page: currentPage };
    let profiles: any[], members: any[], teams: any[];
    let notesById = new Map<string, any[]>();
    if (client) {
      const phones = [...new Set<string>(visible.flatMap(({ mobile }) => [mobile, `91${mobile}`, `+91${mobile}`, `0${mobile}`]))];
      const teamCols = 'id,public_id,created_at,status,captain_user_id,captain_email,captain_phone,payments(status,upgrade_for_plan,plan_change_retired_at)';
      const memberCols = 'team_id,user_id,email,phone';
      const initial = await Promise.all([
        this.readCrmRows(() => client.from('profiles').select('id,email,phone,created_at').in('role', ['participant', 'captain']).in('phone', phones)),
        this.readCrmRows(() => client.from('participants').select(memberCols).eq('edition_slug', editionSlug).in('phone', phones)),
        this.readCrmRows(() => client.from('teams').select(teamCols).eq('edition_slug', editionSlug).in('captain_phone', phones)),
        this.readCrmRows(() => client.from('crm_manual_leads').select('id,notes').eq('edition_slug', editionSlug).in('id', visible.map(row => row.id))),
      ]);
      const [foundProfiles, directMembers, directTeams, foundNotes] = initial;
      profiles = foundProfiles;
      notesById = new Map(foundNotes.map(row => [row.id, row.notes]));
      const ids = profiles.map(row => row.id);
      const [linkedMembers, captainTeams] = ids.length ? await Promise.all([
        this.readCrmRows(() => client.from('participants').select(memberCols).eq('edition_slug', editionSlug).in('user_id', ids)),
        this.readCrmRows(() => client.from('teams').select(teamCols).eq('edition_slug', editionSlug).in('captain_user_id', ids)),
      ]) : [[], []];
      members = [...directMembers, ...linkedMembers];
      const memberTeamIds = [...new Set(members.map(row => row.team_id))];
      const memberTeams = memberTeamIds.length ? await this.readCrmRows(() => client.from('teams')
        .select(teamCols).eq('edition_slug', editionSlug).in('id', memberTeamIds)) : [];
      teams = [...new Map([...directTeams, ...captainTeams, ...memberTeams].map(row => [row.id, row])).values()];
    } else {
      profiles = mockStorage.profiles.filter(row => ['participant','captain'].includes(String(row.role)));
      members = mockStorage.participants.filter(row => row.edition_slug === editionSlug);
      teams = mockStorage.teams.filter(row => row.edition_slug === editionSlug)
        .map(row => ({ ...row, payments: mockStorage.payments.filter(payment => payment.team_id === row.id) }));
      notesById = new Map(visible.map(row => [row.id, row.notes]));
    }
    const leads = visible.map(row => ({
      id: `manual:${row.id}`, account_id: row.id, account_type: 'manual', captain_name: row.name,
      captain_phone: row.mobile, captain_email: row.email, organization: row.organization, created_at: row.created_at,
      ...matchManualRegistration(row, profiles, teams, members),
      lead: { stage: row.stage, next_follow_up_at: row.next_follow_up_at, follow_up_time: row.follow_up_time, owner_id: row.owner_id, updated_at: row.updated_at },
      notes: notesById.get(row.id) || [],
    }));
    return { leads, total, totalPages, page: currentPage };
  }

  async updateManualCrmLead(leadId: string, actorId: string, input: CrmLeadInput & { editionSlug: string }) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    const columns = 'stage, next_follow_up_at, follow_up_time, owner_id, updated_at, notes';
    const rows = (mockStorage as any).crmManualLeads || [];
    const conflict = () => new CrmLeadMoved('This lead changed. Reopen it to get the latest details before saving.');
    if (client) {
      const { data: prior, error: readError } = await client.from('crm_manual_leads').select(columns)
        .eq('id', leadId).eq('edition_slug', input.editionSlug).maybeSingle();
      if (readError) throw readError;
      if (!prior || input.expectedUpdatedAt !== prior.updated_at) throw conflict();
      const at = new Date(Math.max(Date.now(), Date.parse(prior.updated_at) + 1)).toISOString();
      const notes = [...(prior.notes || []), ...crmEntries(input, prior, actorId, at)];
      const { data, error } = await client.from('crm_manual_leads')
        .update({ ...crmFields(input, prior), updated_by: actorId, updated_at: at, notes })
        .eq('id', leadId).eq('edition_slug', input.editionSlug).eq('updated_at', prior.updated_at).select(columns).maybeSingle();
      if (error) throw error;
      if (!data) throw conflict();
      return data;
    }
    const prior = rows.find((row: any) => row.id === leadId && row.edition_slug === input.editionSlug);
    if (!prior || input.expectedUpdatedAt !== prior.updated_at) throw conflict();
    const at = new Date(Math.max(Date.now(), Date.parse(prior.updated_at) + 1)).toISOString();
    const notes = [...prior.notes, ...crmEntries(input, prior, actorId, at)];
    const record = { ...crmFields(input, prior), updated_at: at, notes };
    Object.assign(prior, record, { updated_by: actorId });
    return record;
  }

  async getCrmManagerReport(editionSlug: string) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    const [profiles, teams, participants, owners] = await Promise.all([
      client ? this.readCrmRows(() => client.from('profiles').select('id, email, role, created_at').in('role', ['participant', 'captain']))
        : Promise.resolve(mockStorage.profiles),
      client ? this.readCrmRows(() => client.from('teams')
        .select('id, captain_user_id, captain_email, status, created_at, referrer_type, referred_by_code, payments(status, provider, upgrade_for_plan, plan_change_retired_at, created_at)')
        .eq('edition_slug', editionSlug))
        : Promise.resolve((mockStorage.teams as any[]).filter(team => team.edition_slug === editionSlug)
          .map(team => ({ ...team, payments: mockStorage.payments.filter(payment => payment.team_id === team.id) }))),
      client ? this.readCrmRows(() => client.from('participants').select('id, team_id, email, user_id').eq('edition_slug', editionSlug))
        : Promise.resolve(mockStorage.participants.filter(member => member.edition_slug === editionSlug)),
      this.listCrmOwners(),
    ]);
    const queue = selectPendingCrmLeads(profiles, teams, participants, '');
    const tracking = await this.readCrmTracking(queue, false);
    // The report needs tracking fields only. It doesn't return names of leads,
    // email addresses, internal notes, attribution codes, or payment identifiers.
    const tracked = attachCrmLeadNotes(queue, tracking.teams, tracking.users);
    return summarizeCrmManagerReport(teams, tracked, owners);
  }

  private async readCrmRows(makeQuery: () => any, orderBy = 'id'): Promise<any[]> {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await makeQuery().order(orderBy).range(offset, offset + 499);
      if (error) throw new Error(error.message);
      rows.push(...(data || []));
      if (!data || data.length < 500) return rows;
    }
  }

  private async readCrmTracking(rows: { account_type: string; account_id: string; captain_user_id?: string }[], notes: boolean) {
    const client = this.connection.isLive ? this.connection.client : null;
    if (!client) return { teams: (mockStorage as any).helpdeskLeadNotes || [], users: (mockStorage as any).helpdeskUserLeadNotes || [] };
    const teamIds = rows.filter(row => row.account_type === 'squad').map(row => row.account_id);
    const userIds = [...new Set(rows.map(row => row.account_type === 'user' ? row.account_id : row.captain_user_id).filter((id): id is string => Boolean(id)))];
    const read = async (table: string, key: string, ids: string[]) => {
      const result: any[] = [];
      // Limit URL size and only fetch note bodies for leads on the visible page.
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await client.from(table).select(`${key}, ${crmTrackingColumns}${notes ? ', notes' : ''}`).in(key, ids.slice(i, i + 100));
        if (error) throw new Error(error.message);
        result.push(...(data || []));
      }
      return result;
    };
    const [teams, users] = await Promise.all([
      read('helpdesk_leads', 'team_id', teamIds), read('helpdesk_user_leads', 'user_id', userIds),
    ]);
    return { teams, users };
  }

  async getCrmPaymentSnapshot(teamId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    if (client) {
      const { data, error } = await client.from('teams')
        .select('status, captain_user_id, captain_email, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, checkout_started_at, spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price, payments(order_id, provider, status, plan_change_retired_at, upgrade_for_plan)')
        .eq('id', teamId).eq('edition_slug', editionSlug).maybeSingle();
      if (error) throw error;
      return data;
    }
    const team = mockStorage.teams.find(row => row.id === teamId && row.edition_slug === editionSlug);
    return team ? { ...team, status: String(team.status), payments: mockStorage.payments.filter(row => row.team_id === teamId) } : null;
  }

  async listCrmOwners(): Promise<CrmPerson[]> {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    let people: any[];
    if (client) {
      const [primary, grants] = await Promise.all([
        this.readCrmRows(() => client.from('profiles').select('id, full_name').in('role', crmStaffRoles)),
        this.readCrmRows(() => client.from('staff_role_grants').select('profile_id, profiles(id, full_name)').in('role', crmStaffRoles), 'profile_id'),
      ]);
      people = [...primary, ...grants.map(grant => grant.profiles).filter(Boolean)];
    } else {
      people = mockStorage.profiles.filter(profile => crmStaffRoles.includes(String(profile.role))
        || [...(mockStorage.staffRoleGrants.get(String(profile.id)) ?? [])].some(role => crmStaffRoles.includes(role)));
    }
    return [...new Map<string, CrmPerson>(people.map(row => [row.id, { id: row.id, name: row.full_name || 'CRM staff member' }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  private async saveLiveHelpdeskLead(client: NonNullable<DatabaseConnection['client']>, kind: 'team' | 'user', leadId: string, actorId: string, input: CrmLeadInput) {
    const table = kind === 'team' ? 'helpdesk_leads' : 'helpdesk_user_leads';
    const key = kind === 'team' ? 'team_id' : 'user_id';
    const columns = `${key}, ${crmTrackingColumns}, notes`;
    const saveError = (message: string) => new Error(/helpdesk_(?:user_)?leads.*schema cache|could not find the table/i.test(message)
      ? 'Lead tracking is not enabled in the database yet. Apply migration 20261202120000_helpdesk_leads.sql, then retry.'
      : `Unable to save lead details: ${message}`);

    for (let attempt = 0; attempt < 4; attempt++) {
      const { data: rawExisting, error: readError } = await client.from(table).select(columns).eq(key, leadId).maybeSingle();
      if (readError) throw saveError(readError.message);
      const existing = rawExisting as unknown as CrmTracking | null;
      const existingNotes = Array.isArray(existing?.notes) ? existing.notes : [];
      // Treat updated_at as a version. Concurrent writers must not reuse it even in the same millisecond.
      const updated_at = new Date(Math.max(Date.now(), existing ? Date.parse(existing.updated_at) + 1 : 0)).toISOString();
      let prior = existing;
      if (!prior && input.sourceAccountId) {
        const { data, error } = await client.from('helpdesk_user_leads').select(crmTrackingColumns).eq('user_id', input.sourceAccountId).maybeSingle();
        if (error) throw saveError(error.message);
        prior = data as CrmTracking | null;
      }
      if (input.expectedUpdatedAt !== undefined && (prior?.updated_at ?? null) !== input.expectedUpdatedAt) throw new CrmLeadMoved('Another team member updated this lead. Copy any unsaved notes, then reopen it to get the latest details.');
      const fields = { ...crmFields(input, prior), updated_by: actorId, updated_at };
      const entries = crmEntries(input, prior, actorId, updated_at);
      const notes = [...existingNotes, ...entries];
      if (existing) {
        const { data, error } = await client.from(table)
          .update(entries.length ? { ...fields, notes } : fields)
          .eq(key, leadId).eq('updated_at', existing.updated_at).select(columns).maybeSingle();
        if (error) throw saveError(error.message);
        if (data) return data;
      } else {
        const { data, error } = await client.from(table)
          .insert({ [key]: leadId, ...fields, ...(entries.length ? { notes } : {}) }).select(columns).single();
        if (!error) return data;
        if (error.code !== '23505') throw saveError(error.message);
      }
      // Another save changed or created the row. Read its latest notes before trying again.
    }
    throw new Error('This lead changed while you were saving. Please retry.');
  }

  private saveMockCrmLead(kind: 'team' | 'user', id: string, actorId: string, input: CrmLeadInput) {
    const stamp = new Date().toISOString();
    const storageKey = kind === 'team' ? 'helpdeskLeadNotes' : 'helpdeskUserLeadNotes';
    const key = kind === 'team' ? 'team_id' : 'user_id';
    const leads = ((mockStorage as any)[storageKey] ||= []) as any[];
    let lead = leads.find(record => record[key] === id);
    const prior = lead ?? (input.sourceAccountId && ((mockStorage as any).helpdeskUserLeadNotes || [])
      .find((record: any) => record.user_id === input.sourceAccountId));
    if (input.expectedUpdatedAt !== undefined && (prior?.updated_at ?? null) !== input.expectedUpdatedAt) throw new CrmLeadMoved('Another team member updated this lead. Copy any unsaved notes, then reopen it to get the latest details.');
    const entries = crmEntries(input, prior, actorId, stamp);
    if (!lead) { lead = { [key]: id, notes: [] }; leads.push(lead); }
    Object.assign(lead, crmFields(input, prior), { updated_by: actorId, updated_at: stamp });
    lead.notes.push(...entries);
    return lead;
  }

  async updateHelpdeskLead(teamId: string, actorId: string, input: CrmLeadInput) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    if (input.editionSlug) {
      let team: { status?: string; captain_user_id?: string; payments?: any[] } | null;
      if (client) {
        const { data, error } = await client.from('teams').select('status, captain_user_id, payments(status, upgrade_for_plan)')
          .eq('id', teamId).eq('edition_slug', input.editionSlug).maybeSingle();
        if (error) throw error;
        team = data;
      } else {
        const source = mockStorage.teams.find(row => row.id === teamId && row.edition_slug === input.editionSlug);
        team = source ? { status: String(source.status), captain_user_id: typeof source.captain_user_id === 'string' ? source.captain_user_id : undefined,
          payments: mockStorage.payments.filter(row => row.team_id === teamId) } : null;
      }
      if (!team || !['draft', 'pending_payment', 'waitlisted'].includes(team.status || '')
        || (team.payments || []).some((row: any) => row.status === 'success' && !row.upgrade_for_plan)) {
        throw new CrmLeadMoved();
      }
      input = { ...input, sourceAccountId: team.captain_user_id || undefined };
    }
    return client ? this.saveLiveHelpdeskLead(client, 'team', teamId, actorId, input) : this.saveMockCrmLead('team', teamId, actorId, input);
  }

  async updateHelpdeskUserLead(userId: string, actorId: string, input: CrmLeadInput) {
    this.connection.assertCanExecute();
    const client = this.connection.isLive ? this.connection.client : null;
    if (client) {
      const { data: profile, error: profileError } = await client.from('profiles').select('id, email').eq('id', userId).in('role', ['participant', 'captain']).maybeSingle();
      if (profileError) throw new Error(`Unable to verify user account: ${profileError.message}`);
      if (!profile) throw new CrmLeadMoved();
      if (input.editionSlug) {
        const [captained, membership, byEmail] = await Promise.all([
          client.from('teams').select('id').eq('edition_slug', input.editionSlug).eq('captain_user_id', userId).limit(1),
          client.from('participants').select('id').eq('edition_slug', input.editionSlug).eq('user_id', userId).not('team_id', 'is', null).limit(1),
          profile.email ? client.from('teams').select('id').eq('edition_slug', input.editionSlug).ilike('captain_email', String(profile.email).replace(/[\\%_*]/g, '\\$&')).limit(1) : { data: [], error: null },
        ]);
        for (const matched of [captained, membership, byEmail]) {
          if (matched.error) throw matched.error;
          if (matched.data?.length) throw new CrmLeadMoved();
        }
      }
      return this.saveLiveHelpdeskLead(client, 'user', userId, actorId, input);
    }
    if (input.editionSlug && (mockStorage.teams.some((row: any) => row.edition_slug === input.editionSlug && row.captain_user_id === userId)
      || mockStorage.participants.some((row: any) => row.edition_slug === input.editionSlug && row.team_id && row.user_id === userId))) throw new CrmLeadMoved();
    return this.saveMockCrmLead('user', userId, actorId, input);
  }

  async confirmCashPayment(orderId: string, confirmedBy: string, method: 'cash' | 'upi' = 'cash', reference?: string) {
    this.connection.assertCanExecute();
    if (orderId.startsWith('cash_desk_')) {
      const client = this.connection.isLive ? this.connection.client : null;
      if (!client) throw new Error('Desk collection requires the payment ledger.');
      const { data, error } = await client.rpc('confirm_prepared_squad_collection', {
        p_order_id: orderId, p_actor_id: confirmedBy, p_method: method, p_reference: reference ?? null,
      });
      if (error) throw new Error(error.code === '23514' ? error.message : 'Could not verify the recorded payment.');
      return data as { success: boolean; duplicate: boolean; teamId: string };
    }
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

export class CrmLeadMoved extends Error {
  constructor(message = 'This registration has moved. Close the lead and refresh the list before saving again.') { super(message); }
}

export function buildPendingCrmLeads(profiles: any[], teams: any[], participants: any[], teamNotes: any[], userNotes: any[], query = '') {
  return attachCrmLeadNotes(selectPendingCrmLeads(profiles, teams, participants, query), teamNotes, userNotes);
}

function attachCrmLeadNotes<T extends { account_type: string; account_id: string; captain_user_id?: string }>(rows: T[], teamNotes: any[], userNotes: any[]) {
  const squadNotes = new Map(teamNotes.map(note => [note.team_id, note]));
  const profileNotes = new Map(userNotes.map(note => [note.user_id, note]));
  return rows.map(row => {
    const account = profileNotes.get(row.account_type === 'user' ? row.account_id : row.captain_user_id);
    const squad = row.account_type === 'squad' ? squadNotes.get(row.account_id) : undefined;
    const lead = squad || account || null;
    const notes = [...(account?.notes || []), ...(squad?.notes || [])]
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    // History returned once; avoid duplicating note bodies in the response.
    return { ...row, lead: lead ? { stage: lead.stage, next_follow_up_at: lead.next_follow_up_at,
      follow_up_time: lead.follow_up_time, owner_id: lead.owner_id, updated_at: lead.updated_at } : null, notes };
  });
}

function selectPendingCrmLeads(profiles: any[], teams: any[], participants: any[], query: string) {
  const email = (value: unknown) => String(value || '').trim().toLowerCase();
  const profileById = new Map(profiles.map(profile => [profile.id, profile]));
  const linkedIds = new Set<string>();
  const linkedEmails = new Set<string>();
  const teamIds = new Set(teams.map(team => team.id));
  const link = (id: string, address: unknown) => {
    if (id) linkedIds.add(id);
    if (email(address)) linkedEmails.add(email(address));
  };
  const membersByTeam = new Map<string, any[]>();
  for (const team of teams) link(team.captain_user_id, team.captain_email);
  for (const member of participants) {
    if (!teamIds.has(member.team_id)) continue;
    link(member.user_id, member.email);
    const members = membersByTeam.get(member.team_id) || [];
    members.push(member);
    membersByTeam.set(member.team_id, members);
  }
  const matches = (...values: unknown[]) => !query || values.some(value => String(value || '').toLowerCase().includes(query));
  const squads = teams.filter(team => ['draft', 'pending_payment', 'waitlisted'].includes(team.status)
    && !(team.payments || []).some((payment: any) => payment.status === 'success' && !payment.upgrade_for_plan)
    && matches(team.team_name, team.captain_name, team.captain_email, team.captain_phone,
      ...(membersByTeam.get(team.id) || []).flatMap(member => [member.name, member.email, member.phone])))
    .map(team => {
      const { payments, ...record } = team;
      const registration_stage = squadFollowUpStage(team);
      const sortedDates = (items: any[]) => items.map(row => row.created_at).filter(Boolean).sort();
      const checkout_at = sortedDates((payments || []).filter((row: any) => !row.upgrade_for_plan))[0];
      const stageSince = registration_stage === 'payment_pending'
        ? sortedDates(currentRegistrationPayments(payments).filter(row => !row.upgrade_for_plan))[0]
        : registration_stage === 'waitlisted' ? undefined : team.created_at;
      return { ...record, account_id: team.id, account_type: 'squad', registration_stage,
        account_created_at: profileById.get(team.captain_user_id)?.created_at,
        checkout_at, stage_since: stageSince, participants: membersByTeam.get(team.id) || [] };
    });
  const users = profiles.filter(profile => ['participant', 'captain'].includes(profile.role)
    && !linkedIds.has(profile.id) && !linkedEmails.has(email(profile.email))
    && matches(profile.full_name, profile.email, profile.phone, profile.organization))
    .map(profile => ({ id: `user:${profile.id}`, account_id: profile.id, account_type: 'user', user_id: profile.id, captain_name: profile.full_name, captain_email: profile.email, captain_phone: profile.phone, organization: profile.organization, user_role: profile.role, created_at: profile.created_at, stage_since: profile.created_at, status: 'user_account', registration_stage: 'squad_pending' as const, team_name: 'No squad linked', participants: [] }));
  return [...users, ...squads].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || String(a.id).localeCompare(String(b.id)));
}

