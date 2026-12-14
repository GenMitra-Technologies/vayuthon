import { isSquadNameConflict, SquadNameTakenError } from '../../utils/registration-errors.ts';
import { readAllPages } from '../paged-query.ts';
import { listAdminRegistrations, type AdminRegistrationView } from '../admin-roster.ts';
import { REGISTRATION_PLANS } from '../../../../shared/registration-plans.ts';
import { csvCell } from '../../utils/csv.ts';
import { capacityFromCount, CAPACITY_FULL_MESSAGE } from '../../../../shared/registration-capacity.ts';
import { generateSquadReferralCode } from '../../../../shared/referrals.ts';
import {
  type ConsentEvent,
  hasConsent,
  currentConsent,
  consentEvents,
} from '../consent.ts';
import { normalizeCollegeName, isCollegeDomain } from '../leaderboard-service.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class RegistrationService {
  private readonly connection: Pick<DatabaseConnection, 'allowMock' | 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getEventConfig'
    | 'resolveOrCreateCollege'
    | 'resolveReferralCode'
    | 'syncParticipantToProfile'
  >;

  constructor(
    connection: RegistrationService['connection'],
    db: RegistrationService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getRegistrationCapacity(editionSlug: string, config?: Record<string, any>) {
    this.connection.assertCanExecute();
    const current = config || await this.db.getEventConfig(editionSlug);
    const limit = current.squad_registration_limit ?? null;
    if (limit === null) return capacityFromCount(null, 0);
    let confirmed: number;
    if (this.connection.isLive && this.connection.client) {
      const { count, error } = await this.connection.client.from('teams').select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']);
      if (error) throw new Error(`Unable to check squad registration capacity: ${error.message}`);
      confirmed = count || 0;
    } else {
      confirmed = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(team.status)).length;
    }
    return capacityFromCount(limit, confirmed);
  }

  async joinWaitlist(entry: {
    editionSlug: string;
    name: string;
    email: string;
    phone: string;
    squadDetails?: Record<string, unknown>;
  }) {
    this.connection.assertCanExecute();
    const record = {
      edition_slug: entry.editionSlug,
      name: entry.name.trim(),
      email: entry.email.trim().toLowerCase(),
      phone: entry.phone.trim(),
      squad_details: entry.squadDetails || {},
      status: 'waiting',
      created_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('registration_waitlist')
        .insert(record)
        .select('*')
        .single();
      if (error) throw new Error(`Unable to join waitlist: ${error.message}`);
      return data;
    }

    const row = {
      id: crypto.randomUUID(),
      ...record,
      notified_at: null,
    };
    mockStorage.waitlist.push(row);
    return row;
  }

  async getWaitlist(editionSlug: string, allPages = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      if (allPages) {
        return readAllPages<any>((from, to) => this.connection.client!
          .from('registration_waitlist')
          .select('id, name, email, phone, squad_details, status, notified_at, created_at', from === 0 ? { count: 'exact' } : undefined)
          .eq('edition_slug', editionSlug)
          .order('created_at', { ascending: true }).order('id', { ascending: true })
          .range(from, to), 'admin waitlist');
      }
      const { data, error } = await this.connection.client
        .from('registration_waitlist')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: true });
      if (error) throw new Error(`Unable to load waitlist: ${error.message}`);
      return data || [];
    }
    return mockStorage.waitlist
      .filter((w: any) => w.edition_slug === editionSlug)
      .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }

  async getWaitlistCount(editionSlug: string): Promise<number> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { count, error } = await this.connection.client
        .from('registration_waitlist')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .eq('status', 'waiting');
      if (error) {
        console.warn('[DatabaseService] Failed to get waitlist count:', error.message);
        return 0;
      }
      return count || 0;
    }
    return mockStorage.waitlist.filter((w: any) => w.edition_slug === editionSlug && w.status === 'waiting').length;
  }

  async markWaitlistNotified(id: string) {
    this.connection.assertCanExecute();
    const nowIso = new Date().toISOString();
    if (this.connection.isLive && this.connection.client) {
      await this.connection.client
        .from('registration_waitlist')
        .update({ status: 'notified', notified_at: nowIso })
        .eq('id', id);
      return;
    }
    const item = mockStorage.waitlist.find((w: any) => w.id === id);
    if (item) {
      (item as any).status = 'notified';
      (item as any).notified_at = nowIso;
    }
  }

  async createTeamAtomic(params: {
    editionSlug: string;
    teamName: string;
    problemStatement: string;
    solutionMedium: string;
    hardwareDetails?: string;
    theme?: string;
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    captainConsent: boolean;
    participants: Array<Record<string, unknown>>;
    fee: number;
    orderId: string | null;
    provider: string;
    plan?: string;
    originalPrice?: number;
    couponDiscount?: number;
    couponReservationId?: string | null;
    isSpotRegistration?: boolean;
    spotPrices?: { teamPass: number; meals: number; surcharge: number };
    isAdminRegistration?: boolean;
    deferredPublicCheckout?: boolean;
    waitlistActor?: string;
    attribution?: Record<string, unknown>;
  }) {
    this.connection.assertCanExecute();
    const isSpotRegistration = params.isSpotRegistration && !params.isAdminRegistration;
    if (isSpotRegistration && (!params.plan || !params.spotPrices)) {
      throw new Error('Spot registration needs a selected plan and current pricing. Refresh the registration form and try again.');
    }
    params.plan ||= 'team_pass';

    // Pre-resolve or auto-create pending college records for any unlisted/custom colleges
    for (const p of params.participants) {
      const rawCollege = (p.college as string) || '';
      const cId = (p.college_id as string) || (p.collegeId as string);
      if (rawCollege && (!cId || cId === 'null' || cId === 'undefined')) {
        const resolved = await this.db.resolveOrCreateCollege({ collegeName: rawCollege });
        if (resolved) {
          p.college_id = resolved.collegeId;
          p.collegeId = resolved.collegeId;
          if (!p.college) p.college = resolved.collegeName;
        }
      } else if (cId && !p.college_id) {
        p.college_id = cId;
      }
    }

    if (this.connection.isLive && this.connection.client) {
      const functionName = params.waitlistActor ? 'create_waitlist_granted_team' : params.deferredPublicCheckout ? 'create_deferred_public_team'
        : params.spotPrices ? 'create_priced_spot_team' : params.isAdminRegistration
        ? 'create_admin_team_with_participants'
        : params.hardwareDetails?.trim() ? 'create_team_with_hardware' : 'create_team_with_participants';
      const registration = {
        p_edition_slug: params.editionSlug,
        p_team_name: params.teamName,
        p_problem_statement: params.problemStatement,
        p_solution_medium: params.solutionMedium,
        p_captain_name: params.captainName,
        p_captain_email: params.captainEmail,
        p_captain_phone: params.captainPhone,
        p_captain_consent: params.captainConsent,
        p_participants: params.participants,
        p_fee: params.fee,
        p_order_id: params.orderId,
        p_provider: params.provider,
      };
      const { data, error } = await this.connection.client.rpc(functionName, params.spotPrices ? {
        ...registration,
        p_registration_plan: params.plan,
        p_team_pass_price: params.spotPrices.teamPass,
        p_meals_price: params.spotPrices.meals,
      } : params.isAdminRegistration ? {
        ...registration,
        p_registration_plan_id: params.plan || 'team_pass',
        p_original_fee: params.originalPrice ?? params.fee,
        p_discount_amount: params.couponDiscount ?? 0,
        p_coupon_reservation_id: params.couponReservationId ?? null,
      } : {
        ...registration,
        p_registration_plan_id: params.plan || 'team_pass',
        p_original_fee: params.originalPrice ?? params.fee,
        p_discount_amount: params.couponDiscount ?? 0,
        p_coupon_reservation_id: params.couponReservationId ?? null,
        ...(['create_deferred_public_team', 'create_waitlist_granted_team', 'create_team_with_hardware'].includes(functionName)
          ? { p_hardware_details: params.hardwareDetails?.trim() || null }
          : {}),
        ...(params.waitlistActor ? { p_waitlist_actor: params.waitlistActor } : {}),
      });

      if (error) {
        if (isSquadNameConflict(error)) throw new SquadNameTakenError();
        if (error.message?.includes('participants_active_edition_email_key')) {
          throw new Error('This email is already attached to an active squad in this event. Each account can belong to one squad. If this looks wrong, contact event staff so they can check the existing squad record.');
        }
        throw new Error(error.message);
      }

      // Public registrations use a wrapper RPC that writes hardware details in
      // the same database transaction as the team and participant records.
      // Older spot/admin RPCs have no wrapper yet, so keep their follow-up
      // update best-effort: a secondary write failure must not tell the caller
      // that an already-created squad failed to register.
      if (params.hardwareDetails?.trim() && data?.team_id && !['create_deferred_public_team', 'create_waitlist_granted_team', 'create_team_with_hardware'].includes(functionName)) {
        const { error: detailsError } = await this.connection.client
          .from('teams')
          .update({ hardware_details: params.hardwareDetails.trim() })
          .eq('id', data.team_id);
        if (detailsError) console.error('[RegistrationService] Hardware details could not be saved after squad creation:', detailsError.message);
      }

      // If captain already has an account, link captain_user_id immediately
      try {
        const cleanCaptainEmail = params.captainEmail.toLowerCase().trim();
        const { data: existingProfile } = await this.connection.client
          .from('profiles')
          .select('id')
          .eq('email', cleanCaptainEmail)
          .maybeSingle();

        if (!params.waitlistActor && existingProfile?.id && data?.team_id) {
          await this.connection.client
            .from('teams')
            .update({ captain_user_id: existingProfile.id })
            .eq('id', data.team_id);
        }

        // Squad referral code & attribution in live client
        if (data?.team_id) {
          let liveSquadCode = generateSquadReferralCode();
          let liveReferredByCode: string | null = null;
          let liveReferrerType: string | null = null;
          let liveReferrerId: string | null = null;
          let liveReferredAt: string | null = null;

          const incCode = (params as any).referralCode || (params as any).referredByCode;
          if (incCode && typeof incCode === 'string') {
            const resolved = await this.db.resolveReferralCode(
              incCode,
              params.captainEmail,
              params.captainPhone,
              params.editionSlug
            );
            if (resolved) {
              liveReferredByCode = resolved.code;
              liveReferrerType = resolved.type;
              liveReferrerId = resolved.id;
              liveReferredAt = new Date().toISOString();
            }
          }

          const attr = ((params as any).attribution || {}) as Record<string, unknown>;
          const utmSource = typeof attr.utmSource === 'string' && attr.utmSource.trim() ? attr.utmSource.trim().slice(0, 100) : null;
          const utmMedium = typeof attr.utmMedium === 'string' && attr.utmMedium.trim() ? attr.utmMedium.trim().slice(0, 100) : null;
          const utmCampaign = typeof attr.utmCampaign === 'string' && attr.utmCampaign.trim() ? attr.utmCampaign.trim().slice(0, 100) : null;
          const utmTerm = typeof attr.utmTerm === 'string' && attr.utmTerm.trim() ? attr.utmTerm.trim().slice(0, 100) : null;
          const utmContent = typeof attr.utmContent === 'string' && attr.utmContent.trim() ? attr.utmContent.trim().slice(0, 100) : null;
          const initialReferrer = typeof attr.referrer === 'string' && attr.referrer.trim() ? attr.referrer.trim().slice(0, 500) : null;
          const landingPath = typeof attr.landingPath === 'string' && attr.landingPath.trim() ? attr.landingPath.trim().slice(0, 250) : null;

          await this.connection.client
            .from('teams')
            .update({
              referral_code: liveSquadCode,
              referred_by_code: liveReferredByCode,
              referrer_type: liveReferrerType,
              referrer_id: liveReferrerId,
              referred_at: liveReferredAt,
              show_in_top_referrers: Boolean((await this.db.getEventConfig(params.editionSlug).catch(() => null))?.public_top_referring_squads_enabled),
              utm_source: utmSource,
              utm_medium: utmMedium,
              utm_campaign: utmCampaign,
              utm_term: utmTerm,
              utm_content: utmContent,
              initial_referrer: initialReferrer,
              landing_path: landingPath,
              attribution_raw: attr,
            })
            .eq('id', data.team_id);
        }
      } catch (linkErr) {
        console.warn('[SupabaseService] Auto-linking captain_user_id or updating sponsor consent on createTeamAtomic failed non-critically:', linkErr);
      }

      for (const participant of params.participants) {
        await this.db.syncParticipantToProfile({
          email: String(participant.email || '').toLowerCase().trim(),
          participant_status: (participant.participant_status as string) || (participant.participantStatus as string) || 'student',
          college: (participant.college as string) || '',
          college_id: (participant.college_id as string) || (participant.collegeId as string) || null,
          degree: (participant.degree as string) || '',
          graduation_year: participant.graduation_year != null ? Number(participant.graduation_year) : (participant.graduationYear != null ? Number(participant.graduationYear) : null),
          organization: (participant.organization as string) || '',
          job_role: (participant.job_role as string) || (participant.jobRole as string) || '',
        }).catch((err) => console.warn('[SupabaseService] Create-team participant->profile sync failed non-critically:', err?.message || err));
      }

      return data;
    }

    const capacityConfig = await this.db.getEventConfig(params.editionSlug);
    const confirmedCount = mockStorage.teams.filter((team: any) => team.edition_slug === params.editionSlug && ['confirmed', 'checked_in'].includes(team.status)).length;
    if (capacityFromCount(capacityConfig.squad_registration_limit ?? null, confirmedCount).full) throw new Error(CAPACITY_FULL_MESSAGE);

    // Local in-memory atomic simulation for zero-dependency test runs
    // 1. Enforce unique team_name
    const duplicateTeam = mockStorage.teams.find(
      (t) => (t as any).edition_slug === params.editionSlug &&
        (t as any).team_name.toLowerCase() === params.teamName.toLowerCase().trim()
    );
    if (duplicateTeam) {
      throw new SquadNameTakenError();
    }

    // 2. Enforce unique participant emails
    for (const p of params.participants) {
      const cleanEmail = String(p.email || '').toLowerCase().trim();
      if (!cleanEmail) continue;
      const duplicateParticipant = mockStorage.participants.find(
        (existing) => (existing as any).edition_slug === params.editionSlug &&
          (existing as any).email.toLowerCase().trim() === cleanEmail &&
          mockStorage.teams.some((team: any) => team.id === (existing as any).team_id && team.status !== 'cancelled')
      );
      if (duplicateParticipant) {
        throw new Error(`Participant with email '${cleanEmail}' is already registered in edition ${params.editionSlug}.`);
      }
    }

    // Generate squad unique referral code (e.g. SQ-XXXXXX)
    let squadReferralCode = generateSquadReferralCode();
    while (mockStorage.teams.some((t: any) => t.referral_code === squadReferralCode)) {
      squadReferralCode = generateSquadReferralCode();
    }

    let referredByCode: string | null = null;
    let referrerType: string | null = null;
    let referrerId: string | null = null;
    let referredAt: string | null = null;

    const incomingCode = (params as any).referralCode || (params as any).referredByCode;
    if (incomingCode && typeof incomingCode === 'string') {
      const resolved = await this.db.resolveReferralCode(
        incomingCode,
        params.captainEmail,
        params.captainPhone,
        params.editionSlug
      );
      if (resolved) {
        referredByCode = resolved.code;
        referrerType = resolved.type;
        referrerId = resolved.id;
        referredAt = new Date().toISOString();
      }
    }

    const teamId = crypto.randomUUID();
    const team = {
      id: teamId,
      public_id: `VAYU26-SQ-${String(mockStorage.teams.length + 1).padStart(4, '0')}`,
      edition_slug: params.editionSlug,
      team_name: params.teamName.trim(),
      registration_plan: params.plan || null,
      registration_plan_id: params.plan || 'team_pass',
      original_price: params.originalPrice ?? params.fee,
      spot_registration_surcharge: params.spotPrices?.surcharge,
      spot_team_pass_price: params.spotPrices?.teamPass,
      spot_team_pass_meals_price: params.spotPrices
        ? REGISTRATION_PLANS.team_pass_meals.price + params.spotPrices.surcharge
        : undefined,
      coupon_discount: params.couponDiscount ?? 0,
      public_checkout_deferred: Boolean(params.deferredPublicCheckout && params.fee > 0),
      deferred_coupon_reservation_id: params.deferredPublicCheckout && params.fee > 0 ? params.couponReservationId : null,
      amount_paid: 0,
      problem_statement_title: params.problemStatement.trim(),
      solution_medium: params.solutionMedium,
      hardware_details: params.hardwareDetails?.trim() || null,
      captain_name: params.captainName.trim(),
      captain_email: params.captainEmail.toLowerCase().trim(),
      captain_phone: params.captainPhone.trim(),
      status: params.fee <= 0 ? 'confirmed' : 'pending_payment',
      referral_code: squadReferralCode,
      show_in_top_referrers: Boolean(capacityConfig.public_top_referring_squads_enabled),
      referred_by_code: referredByCode,
      referrer_type: referrerType,
      referrer_id: referrerId,
      referred_at: referredAt,
      feedback_token: `feedback_${Math.random().toString(36).slice(2, 16)}`,
      created_at: new Date().toISOString(),
      checkout_started_at: params.orderId ? new Date().toISOString() : null,
      last_reminder_sent_at: null,
      reminders_sent_count: 0,
      unsubscribed_from_reminders: false,
      utm_source: (params as any).attribution?.utmSource || null,
      utm_medium: (params as any).attribution?.utmMedium || null,
      utm_campaign: (params as any).attribution?.utmCampaign || null,
      utm_term: (params as any).attribution?.utmTerm || null,
      utm_content: (params as any).attribution?.utmContent || null,
      initial_referrer: (params as any).attribution?.referrer || null,
      landing_path: (params as any).attribution?.landingPath || null,
      attribution_raw: (params as any).attribution || {},
    };
    mockStorage.teams.push(team);

    for (const p of params.participants) {
      const cleanEmail = String(p.email || '').toLowerCase().trim();
      let collegeId = (p.college_id as string) || (p.collegeId as string);
      if (!collegeId && p.college) {
        const norm = normalizeCollegeName(p.college as string);
        const matched = (mockStorage.colleges as any[]).find(
          (c) =>
            c.normalized_name === norm ||
            (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === norm))
        );
        if (matched) collegeId = matched.id;
      }
      const isAutoVerify = (cleanEmail && isCollegeDomain(cleanEmail)) || params.isSpotRegistration || this.connection.allowMock;
      const verificationStatus = (p.verification_status as string) || (isAutoVerify ? 'verified' : 'unverified');

      const newParticipantRecord = {
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        checkin_token: crypto.randomUUID(),
        confirmation_status: 'pending',
        confirmation_attempts: 0,
        same_device_as_captain: false,
        ...p,
        college_id: collegeId || null,
        theme: (p.theme as string) || params.theme || 'Open Innovation',
        referral_code: (p.referral_code as string) || (p.referralCode as string) || (params as any).referralCode || null,
        verification_status: verificationStatus,
        verified_at: verificationStatus === 'verified' ? new Date().toISOString() : null,
        idea_submitted: Boolean(p.idea_submitted),
        idea_submitted_at: p.idea_submitted ? new Date().toISOString() : null,
        attendance_confirmed: Boolean(p.attendance_confirmed),
        email: cleanEmail,
      };
      mockStorage.participants.push(newParticipantRecord);
      await this.db.syncParticipantToProfile(newParticipantRecord as any);
    }

    if (params.orderId) {
      mockStorage.payments.push({
        id: `pay_${Date.now()}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        order_id: params.orderId,
        provider: params.provider,
        amount: params.fee,
        registration_plan: params.plan || null,
        spot_registration_surcharge: params.spotPrices?.surcharge,
        original_amount: params.originalPrice ?? params.fee,
        discount_amount: params.couponDiscount ?? 0,
        amount_subunits: Math.round(params.fee * 100),
        currency: 'INR',
        status: params.fee <= 0 ? 'success' : 'created',
        created_at: new Date().toISOString(),
      });
    }

    // Mirror the live registration RPC: attach the reserved coupon to this
    // squad atomically, and redeem it immediately when the coupon makes the
    // registration free.
    if (params.couponReservationId) {
      const redemption = (mockStorage.couponRedemptions as any[]).find(
        (row) => row.payment_order_id === params.couponReservationId && row.status === 'reserved',
      );
      if (!redemption) throw new Error('Coupon reservation does not match this registration.');
      redemption.team_id = teamId;
      if (params.deferredPublicCheckout && !redemption.reserved_at) redemption.reserved_at = new Date().toISOString();
      redemption.payment_order_id = params.orderId || params.couponReservationId;
      redemption.captain_email = params.captainEmail.toLowerCase().trim();
      if (params.fee <= 0) {
        redemption.status = 'redeemed';
        redemption.redeemed_at = new Date().toISOString();
      }
    }

    return {
      team_id: teamId,
      status: team.status,
      participant_count: params.participants.length,
    };
  }

  async listRegistrations(editionSlug = '2026', view: AdminRegistrationView = 'full') {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) return listAdminRegistrations(this.connection.client, editionSlug, view);
    return mockStorage.teams
      .filter((team: any) => (team.edition_slug || '2026') === editionSlug)
      .slice()
      .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || String(b.id).localeCompare(String(a.id)))
      .map((t) => ({
        ...t,
        participants: mockStorage.participants.filter((p) => p.team_id === (t as any).id),
        payments: mockStorage.payments.filter((p) => p.team_id === (t as any).id),
        team_staff_assignments: mockStorage.staffAssignments
          .filter((assignment: any) => assignment.team_id === (t as any).id)
          .map((assignment: any) => ({
            ...assignment,
            staff: mockStorage.profiles.find((profile: any) => profile.id === assignment.staff_id) || null,
          })),
        evaluations: mockStorage.evaluations
          .filter((evaluation: any) => evaluation.team_id === (t as any).id)
          .map((evaluation: any) => ({
            ...evaluation,
            round: (mockStorage as any).juryRounds?.find((r: any) => r.id === evaluation.round_id) || { kind: 'legacy' },
            judge: mockStorage.profiles.find((profile: any) => profile.id === evaluation.judge_id) || null,
          })),
    }));
  }

  async upgradeRegistrationPlan(teamId: string, actorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('upgrade_team_registration_plan', { p_team_id: teamId, p_actor_id: actorId });
      if (error) throw new Error(error.message);
      return data;
    }
    const team = (mockStorage.teams as any[]).find((row) => row.id === teamId);
    if (!team) throw new Error('Squad not found.');
    if (team.registration_plan !== 'team_pass') throw new Error('Only Team Pass registrations can be upgraded.');
    const paid = Number(team.amount_paid || 0);
    if (team.spot_team_pass_price != null && (!['confirmed', 'checked_in'].includes(team.status) || paid < team.spot_team_pass_price)) {
      throw new Error('Confirm the original spot payment before requesting a meals upgrade.');
    }
    const mealsPrice = team.spot_team_pass_meals_price ?? REGISTRATION_PLANS.team_pass_meals.price;
    const balance = Math.max(0, mealsPrice - paid);
    const existing = (mockStorage.payments as any[]).find((row) => row.team_id === teamId && row.upgrade_for_plan === 'team_pass_meals' && ['created', 'processing'].includes(row.status));
    if (existing) return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: mealsPrice, amountPaid: paid, balanceDue: Number(existing.amount), paymentOrderId: existing.order_id, alreadyPending: true };
    if (balance === 0) {
      team.registration_plan = 'team_pass_meals'; team.registration_plan_id = 'team_pass_meals'; team.original_price = mealsPrice; team.coupon_discount = 0;
      (mockStorage.teamChangeAudit as any[]).push({ id: crypto.randomUUID(), team_id: teamId, actor_id: actorId, action: 'registration_plan_upgraded', details: { from: 'team_pass', to: 'team_pass_meals', balancePaid: 0, originalPrice: Number(team.original_price || 499), amountPaid: paid, entitlementChange: true }, created_at: new Date().toISOString() });
      return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: mealsPrice, amountPaid: paid, balanceDue: 0, paymentOrderId: null };
    }
    const orderId = `cash_upgrade_${crypto.randomUUID()}`;
    const payment = { id: crypto.randomUUID(), team_id: teamId, edition_slug: team.edition_slug || '2026', provider: 'cash_on_site', order_id: orderId, amount: balance, amount_subunits: balance * 100, currency: 'INR', status: 'created', receipt: `UPG-${teamId.slice(0, 8)}`, registration_plan: 'team_pass_meals', original_amount: balance, discount_amount: 0, upgrade_for_plan: 'team_pass_meals', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    (mockStorage.payments as any[]).push(payment);
    (mockStorage.teamChangeAudit as any[]).push({ id: crypto.randomUUID(), team_id: teamId, actor_id: actorId, action: 'registration_plan_upgrade_requested', details: { from: 'team_pass', to: 'team_pass_meals', balanceDue: balance, originalPrice: mealsPrice, amountAlreadyPaid: paid, paymentOrderId: orderId }, created_at: new Date().toISOString() });
    return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: mealsPrice, amountPaid: paid, balanceDue: balance, paymentOrderId: orderId };
  }

  async cancelRegistrationPlanUpgrade(teamId: string, orderId: string, actorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.rpc('cancel_registration_plan_upgrade', {
        p_team_id: teamId, p_order_id: orderId, p_actor_id: actorId,
      });
      if (error) throw new Error(error.message);
      return;
    }

    const payment = mockStorage.payments.find((row) =>
      row.team_id === teamId && row.order_id === orderId &&
      row.provider === 'cash_on_site' && row.upgrade_for_plan === 'team_pass_meals',
    );
    if (!payment) throw new Error('Upgrade request not found.');
    if (payment.status === 'cancelled') return;
    if (payment.status !== 'created' && payment.status !== 'processing') {
      throw new Error('Only a pending upgrade request can be cancelled.');
    }
    const now = new Date().toISOString();
    payment.status = 'cancelled';
    payment.updated_at = now;
    mockStorage.teamChangeAudit.push({
      id: crypto.randomUUID(), team_id: teamId, actor_id: actorId,
      action: 'registration_plan_upgrade_cancelled',
      details: { paymentOrderId: orderId, balanceDue: payment.amount },
      created_at: now,
    });
  }

  /**
   * Current-edition opportunity export, authorized by purpose-specific current consent.
   */
  async exportSponsorTalentDirectory(editionSlug = '2026'): Promise<string> {
    this.connection.assertCanExecute();
    let participants: any[], profiles: any[], events: ConsentEvent[];
    if (this.connection.client) {
      const results = await Promise.all([
        this.connection.client.from('participants').select('id,name,email,phone,college,degree,graduation_year,edition_slug,confirmation_status,age_category,is_captain').eq('edition_slug', editionSlug),
        this.connection.client.from('current_consent').select('subject_email,edition_slug,purpose,granted,notice_version,method,created_at').eq('edition_slug', editionSlug),
      ]);
      if (results.some(r => r.error)) throw new Error('Unable to build consent-filtered export');
      participants = results[0].data || [];
      events = (results[1].data || []) as ConsentEvent[];
      const emails = participants.map(p => p.email);
      if (emails.length) {
        const { data, error } = await this.connection.client.from('profiles').select('email,linkedin_url,github_url,future_plan,abroad_target_countries,abroad_target_intake,abroad_target_degree,resume_url').in('email', emails);
        if (error) throw new Error('Unable to read export profiles');
        profiles = data || [];
      } else profiles = [];
    } else {
      participants = mockStorage.participants.filter(p => p.edition_slug === editionSlug);
      profiles = mockStorage.profiles;
      events = mockStorage.consentEvents;
    }
    const rows = [['Candidate Name', 'Candidate Email', 'Phone Number', 'College / Institution', 'Degree', 'Graduation Year', 'LinkedIn Profile', 'GitHub Profile', 'Resume URL', 'Future Plan', 'Abroad Target Countries', 'Abroad Target Intake', 'Abroad Target Degree', 'Consent Status']];
    for (const p of participants) {
      if (p.age_category === 'minor' || p.confirmation_status !== 'confirmed') continue;
      const current = currentConsent(events, p.email, editionSlug);
      // Captains make the adult declaration in their registration modal. Member
      // links deliberately do not create that event; their confirmed, non-minor
      // event-processing and purpose-specific grants remain the export gate.
      if (!hasConsent(current, 'event_processing') || (p.is_captain && !hasConsent(current, 'age_18_declaration'))) continue;
      const career = hasConsent(current, 'career_opportunities'), study = hasConsent(current, 'study_abroad_partners');
      if (!career && !study) continue;
      const profile = profiles.find(pr => pr.email.toLowerCase() === p.email.toLowerCase()) || {};
      rows.push([p.name, p.email, p.phone, p.college, p.degree, p.graduation_year, profile.linkedin_url, profile.github_url, profile.resume_url, study ? profile.future_plan : '', study ? (profile.abroad_target_countries || []).join('; ') : '', study ? profile.abroad_target_intake : '', study ? profile.abroad_target_degree : '', [career && 'career_opportunities', study && 'study_abroad_partners'].filter(Boolean).join('; ')]);
    }
    return rows.map(row => row.map(csvCell).join(',')).join('\n');
  }
}
