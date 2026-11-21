import { registrationLimitError, capacityPercentFilled } from '../../../shared/registration-capacity.ts';
import { conductRouter } from './conduct.ts';
import { juryWorkflowRouter } from './jury-workflow.ts';
import { Hono } from 'hono';
import { adminFeedbackRouter } from './event-feedback.ts';
import { DatabaseService } from '../services/supabase.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { parseToTimestamptz } from '../utils/timezone.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  CreateStageSchema,
  UpdateStageSchema,
  UpdateJudgeExpertiseSchema,
  UpdateSquadDomainsSchema,
  AutoAssignJudgesSchema,
  LockPodiumSchema,
  GenerateCredentialsSchema,
  InitDeliberationSchema,
  CertifyDeliberationSchema,
  UpdateRedemptionConfigSchema,
  UpdateSquadComplaintSchema,
  RecordCoordinatorActionSchema,
  CollegeInputSchema,
  UpdateCollegeSchema,
  MergeCollegesSchema,
  LeaderboardConfigSchema,
  RevokeRegistrationSchema,
  AwardCategoryInputSchema,
  AssignAwardInputSchema,
} from '../types/index.ts';
import { invalidateLeaderboardCache } from './leaderboard.ts';
import { LeaderboardEngine } from '../services/leaderboard-service.ts';
import { normalizeReferralMilestones } from '../../../shared/referrals.ts';

export const adminRouter = new Hono<{ Bindings: Record<string, string> }>();

const sponsorTiers = new Set(['title', 'platinum', 'diamond', 'gold', 'silver', 'associate', 'partner', 'technology', 'prize', 'hardware', 'knowledge', 'community']);

const cleanOptionalText = (value: unknown, maxLength: number) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('Sponsor text fields must be strings.');
  const text = value.trim();
  if (text.length > maxLength) throw new Error(`Sponsor text is limited to ${maxLength} characters.`);
  return text || null;
};

const cleanOptionalUrl = (value: unknown, field: string, allowSiteAsset = false) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${field} must be a URL.`);
  const candidate = value.trim();
  if (allowSiteAsset && candidate.startsWith('/')) return candidate;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') throw new Error();
    return url.toString();
  } catch {
    throw new Error(`${field} must be a secure HTTPS URL${allowSiteAsset ? ' or a site asset path beginning with /' : ''}.`);
  }
};

const cleanOptionalTimestamp = (value: unknown, field: string) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) throw new Error(`${field} must be a valid date and time.`);
  return new Date(value).toISOString();
};

const sponsorPayload = (body: Record<string, unknown>, partial = false) => {
  const result: Record<string, unknown> = {};
  const assignText = (key: string, max: number) => {
    const value = cleanOptionalText(body[key], max);
    if (value !== undefined) result[key] = value;
  };
  const assignUrl = (key: string, label: string, allowSiteAsset = false) => {
    const value = cleanOptionalUrl(body[key], label, allowSiteAsset);
    if (value !== undefined) result[key] = value;
  };
  const assignBoolean = (key: string) => {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
      result[key] = body[key];
    }
  };

  if (!partial || body.name !== undefined) {
    const name = cleanOptionalText(body.name, 120);
    if (!name || name.length < 2) throw new Error('Sponsor name must contain at least two characters.');
    result.name = name;
  }
  if (!partial || body.tier !== undefined) {
    if (typeof body.tier !== 'string' || !sponsorTiers.has(body.tier)) throw new Error('Select a valid sponsorship tier.');
    result.tier = body.tier;
  }
  // category, subtitle, and featured_message are NOT NULL in the database with defaults.
  // When an empty input or null is provided, they must be normalized to safe string defaults
  // rather than null to satisfy the PostgreSQL NOT NULL constraints.
  const category = cleanOptionalText(body.category, 80);
  if (category !== undefined) result.category = category ?? 'partner';

  const subtitle = cleanOptionalText(body.subtitle, 280);
  if (subtitle !== undefined) result.subtitle = subtitle ?? '';

  const featuredMessage = cleanOptionalText(body.featured_message, 320);
  if (featuredMessage !== undefined) result.featured_message = featuredMessage ?? '';
  assignText('offer_label', 60);
  assignText('offer_description', 500);
  assignText('offer_instructions', 700);
  assignUrl('logo_url', 'Logo URL', true);
  assignUrl('banner_url', 'Banner artwork URL', true);
  assignUrl('website_url', 'Official website URL');
  assignUrl('offer_url', 'Offer URL');
  ['is_active', 'is_confirmed', 'is_approved', 'is_featured', 'offer_is_approved'].forEach(assignBoolean);
  if (body.display_order !== undefined) {
    // SECURITY FIX: Validate number is finite before checking integer
    const order = Number(body.display_order);
    if (!Number.isFinite(order)) throw new Error('Display priority must be a valid number.');
    if (!Number.isInteger(order) || order < 0 || order > 100000) throw new Error('Display priority must be a whole number between 0 and 100000.');
    result.display_order = order;
  }
  const from = cleanOptionalTimestamp(body.published_from, 'Publication start');
  const until = cleanOptionalTimestamp(body.published_until, 'Publication end');
  if (from !== undefined) result.published_from = from;
  if (until !== undefined) result.published_until = until;
  const effectiveFrom = from === undefined ? null : from;
  const effectiveUntil = until === undefined ? null : until;
  if (effectiveFrom && effectiveUntil && new Date(effectiveUntil).getTime() <= new Date(effectiveFrom).getTime()) {
    throw new Error('Publication end must be after the publication start.');
  }
  return result;
};

// Strict Bearer Auth middleware for admin endpoints (supports Supabase admin/super_admin JWT and ADMIN_API_TOKEN)
adminRouter.use('*', requireAuth(['admin', 'super_admin']));
adminRouter.get('/coupons', async c => {
  const edition = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  return c.json({ success: true, coupons: await new DatabaseService(c.env).listDiscountCoupons(edition) });
});
adminRouter.post('/coupons', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.code !== 'string' || !/^[A-Za-z0-9_-]{3,40}$/.test(body.code.trim()) || !['fixed','percent'].includes(body.discount_type) || !['anyone','email'].includes(body.eligibility)) return c.json({ success: false, error: 'Enter a valid code, discount type, and eligibility.' }, 400);

  // SECURITY FIX: Validate number is finite first
  const value = Number(body.discount_value);
  if (!Number.isFinite(value)) return c.json({ success: false, error: 'Discount value must be a valid number.' }, 400);
  if (value <= 0 || (body.discount_type === 'percent' && value > 100)) return c.json({ success: false, error: 'Discount must be positive; percentage discounts cannot exceed 100%.' }, 400);

  if (body.eligibility === 'email' && (typeof body.eligible_email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.eligible_email))) return c.json({ success: false, error: 'Enter the eligible captain email.' }, 400);

  // SECURITY FIX: Validate maxUses is finite
  const maxUses = body.max_redemptions == null || body.max_redemptions === '' ? null : Number(body.max_redemptions);
  if (maxUses !== null && (!Number.isFinite(maxUses) || !Number.isInteger(maxUses) || maxUses < 1)) return c.json({ success: false, error: 'Maximum redemptions must be a positive whole number.' }, 400);
  if (body.expires_at && Number.isNaN(Date.parse(body.expires_at))) return c.json({ success: false, error: 'Expiry must be a valid date and time.' }, 400);
  const coupon = await new DatabaseService(c.env).saveDiscountCoupon({ edition_slug: body.edition_slug || c.env.EDITION_SLUG || '2026', code: body.code, discount_type: body.discount_type, discount_value: value, eligibility: body.eligibility, eligible_email: body.eligible_email, eligible_team_id: null, max_redemptions: maxUses, starts_at: body.starts_at || null, expires_at: body.expires_at || null, admin_note: typeof body.admin_note === 'string' ? body.admin_note.trim().slice(0, 300) : null }, c.get('user')?.id);
  return c.json({ success: true, coupon }, 201);
});
adminRouter.patch('/coupons/:id', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.is_active !== 'boolean') return c.json({ success: false, error: 'is_active must be a boolean.' }, 400);
  return c.json({ success: true, coupon: await new DatabaseService(c.env).toggleDiscountCoupon(c.req.param('id'), body.is_active) });
});
adminRouter.get('/college-contact-requests', async c => {
  c.header('Cache-Control', 'no-store');
  return c.json({ success: true, requests: await new DatabaseService(c.env).listCollegeContactRequests() });
});
adminRouter.patch('/college-contact-requests/:id', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || !['approved','rejected'].includes(body.status)) return c.json({ error: 'Invalid review status' }, 400);
  const request = await new DatabaseService(c.env).reviewCollegeContactRequest(c.req.param('id'), body.status, c.get('user').id);
  invalidateLeaderboardCache();
  return c.json({ success: true, request });
});

adminRouter.get('/consent/members', async c => {
  c.header('Cache-Control', 'no-store');
  const all = (await new DatabaseService(c.env).confirmations().list()).filter(m => m.edition === (c.env.EDITION_SLUG || '2026'));
  const filter = c.req.query('status');
  const validFilters = [
    'pending','confirmed','flagged','minors','under13','parent_form_pending',
    'minor_waiting','approved_call','approved_paper','refused_no_answer','under13_flagged'
  ];
  if (filter && !validFilters.includes(filter)) return c.json({error:'Invalid status filter'},400);
  const members = all.filter(m => {
    if (!filter) return true;
    if (filter === 'flagged') return m.sameDeviceAsCaptain;
    if (filter === 'minors') return m.ageCategory === 'minor';
    if (filter === 'under13' || filter === 'under13_flagged') return Boolean(m.under13FlaggedAt) || m.ageCategory === 'under_13';
    if (filter === 'parent_form_pending') return m.ageCategory === 'minor' && !m.guardianVerifiedInPersonAt;
    if (filter === 'minor_waiting') return m.ageCategory === 'minor' && !m.under13FlaggedAt && m.guardianApproval?.outcome !== 'agreed';
    if (filter === 'approved_call') return m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'call';
    if (filter === 'approved_paper') return m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'paper';
    if (filter === 'refused_no_answer') return m.ageCategory === 'minor' && (m.guardianApproval?.outcome === 'refused' || m.guardianApproval?.outcome === 'no_answer');
    return m.confirmationStatus === filter;
  });
  const pendingByTeam = Object.fromEntries([...new Set(all.map(m=>m.teamId))].map(id=>[id,all.filter(m=>m.teamId===id&&m.confirmationStatus==='pending').length]));
  const minorCounts = {
    minorWaiting: all.filter(m => m.ageCategory === 'minor' && !m.under13FlaggedAt && m.guardianApproval?.outcome !== 'agreed').length,
    approvedCall: all.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'call').length,
    approvedPaper: all.filter(m => m.ageCategory === 'minor' && m.guardianApproval?.outcome === 'agreed' && m.guardianApproval?.method === 'paper').length,
    refusedNoAnswer: all.filter(m => m.ageCategory === 'minor' && (m.guardianApproval?.outcome === 'refused' || m.guardianApproval?.outcome === 'no_answer')).length,
    under13Flagged: all.filter(m => Boolean(m.under13FlaggedAt) || m.ageCategory === 'under_13').length,
  };
  return c.json({
    success: true,
    members,
    pendingByTeam,
    minorReport: {
      minors: all.filter(m => m.ageCategory === 'minor').length,
      parentFormVerified: all.filter(m => m.ageCategory === 'minor' && m.guardianVerifiedInPersonAt).length,
      under13Flagged: all.filter(m => m.under13FlaggedAt).length,
    },
    minorCounts,
  });
});
adminRouter.post('/consent/members/:id/link', async c => {
  c.header('Cache-Control', 'no-store');
  const db = new DatabaseService(c.env), p = await db.confirmations().participant(c.req.param('id'));
  if (!p || p.edition_slug !== (c.env.EDITION_SLUG || '2026')) return c.json({error:'Member not found'},404);
  return c.json({success:true,link:await db.confirmations().createLink(p.id)});
});

adminRouter.route('/feedback', adminFeedbackRouter);
adminRouter.route('/jury-workflow', juryWorkflowRouter);
adminRouter.route('/conduct', conductRouter);

adminRouter.get('/visitors', async (c) => {
  try {
    const visitors = await new DatabaseService(c.env).listVisitors(c.env.EDITION_SLUG || '2026');
    const paidVisitors = visitors.filter((visitor: any) => visitor.payment_status === 'paid');
    const amountFor = (method?: 'cash' | 'upi') => paidVisitors
      .filter((visitor: any) => !method || visitor.payment_method === method)
      .reduce((total: number, visitor: any) => total + Number(visitor.fee || 0), 0);

    return c.json({
      success: true,
      visitors: visitors.map((visitor: any) => ({
        id: visitor.id,
        publicId: visitor.public_id,
        fullName: visitor.full_name,
        phone: visitor.phone,
        email: visitor.email,
        organization: visitor.organization,
        purpose: visitor.purpose,
        fee: Number(visitor.fee || 0),
        paymentStatus: visitor.payment_status,
        paymentMethod: visitor.payment_method,
        paymentReference: visitor.payment_reference,
        checkedInAt: visitor.checked_in_at,
      })),
      summary: {
        totalVisitors: visitors.length,
        paidVisitors: paidVisitors.length,
        cashAmount: amountFor('cash'),
        upiAmount: amountFor('upi'),
        totalCollected: amountFor(),
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load the visitor register.' }, 500);
  }
});

/**
 * List all registrations with participant breakdowns
 */
adminRouter.get('/registrations', async (c) => {
  const db = new DatabaseService(c.env);
  const teams = await db.listRegistrations();

  return c.json({
    success: true,
    totalTeams: teams.length,
    teams: teams.map((t: any) => ({
      id: t.id,
      teamName: t.team_name,
      captainName: t.captain_name,
      problemStatement: t.problem_statement_title,
      medium: t.solution_medium,
      captain: {
        name: t.captain_name,
        email: t.captain_email,
        phone: t.captain_phone,
      },
      status: t.status,
      utmSource: t.utm_source || null,
      utmMedium: t.utm_medium || null,
      utmCampaign: t.utm_campaign || null,
      utmTerm: t.utm_term || null,
      utmContent: t.utm_content || null,
      initialReferrer: t.initial_referrer || null,
      landingPath: t.landing_path || null,
      referredByCode: t.referred_by_code || null,
      referrerType: t.referrer_type || null,
      plan: t.registration_plan || null,
      originalPrice: t.original_price ?? null,
      amountPaid: t.amount_paid ?? t.payments?.find((payment: any) => payment.status === 'success')?.amount ?? 0,
      couponDiscount: t.coupon_discount ?? 0,
      participantCount: t.participants?.length || 0,
      participants: t.participants?.map((p: any) => ({
        name: p.name,
        email: p.email,
        phone: p.phone,
        college: p.college,
        degree: p.degree,
        graduationYear: p.graduation_year,
        isCaptain: p.is_captain,
      })),
      payment: t.payments?.[0]
        ? {
          orderId: t.payments[0].order_id,
          provider: t.payments[0].provider,
          amount: t.payments[0].amount,
          status: t.payments[0].status,
          plan: t.payments[0].registration_plan || t.registration_plan || null,
        }
        : null,
      assignments: (t.team_staff_assignments || []).map((assignment: any) => ({
        id: assignment.id,
        staffId: assignment.staff_id,
        assignmentType: assignment.assignment_type,
        createdAt: assignment.created_at,
        staff: assignment.staff
          ? { id: assignment.staff.id, fullName: assignment.staff.full_name, email: assignment.staff.email, role: assignment.staff.role }
          : null,
      })),
      evaluations: (t.evaluations || []).map((evaluation: any) => ({
        id: evaluation.id,
        judgeId: evaluation.judge_id,
        roundKind: evaluation.round?.kind || 'legacy',
        totalScore: evaluation.total_score,
        status: evaluation.status,
        updatedAt: evaluation.updated_at,
        judge: evaluation.judge
          ? { id: evaluation.judge.id, fullName: evaluation.judge.full_name, email: evaluation.judge.email }
          : null,
      })),
      createdAt: t.created_at,
    })),
  });
});

/**
 * GET /api/admin/submissions
 * Private workspace listing every confirmed squad and its current submission.
 */
adminRouter.get('/submissions', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const [squads, config] = await Promise.all([
      db.listAdminSubmissions(editionSlug),
      db.getEventConfig(editionSlug),
    ]);
    const submittedCount = squads.filter((squad: any) => Boolean(squad.submission)).length;
    return c.json({
      success: true,
      squads,
      summary: { totalSquads: squads.length, submittedCount, missingCount: squads.length - submittedCount },
      submissionStartAt: config.submission_open_at || null,
      submissionDeadline: config.submission_deadline || null,
      documentationSubmissionStartAt: config.documentation_submission_open_at || null,
      documentationSubmissionDeadline: config.documentation_submission_deadline || null,
      documentationSummary: {
        submittedCount: squads.filter((squad: any) => Boolean(squad.documentationSubmission)).length,
        missingCount: squads.filter((squad: any) => !squad.documentationSubmission).length,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load squad submissions.' }, 500);
  }
});

adminRouter.post('/registrations/:id/upgrade-meals', async (c) => {
  try {
    const result = await new DatabaseService(c.env).upgradeRegistrationPlan(c.req.param('id'), c.get('user').id);
    return c.json({ success: true, upgrade: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to upgrade this registration.' }, 400);
  }
});

/**
 * Update operational event settings
 */
const handleUpdateEventConfig = async (c: any) => {
  const body = await c.req.json();
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  const allowedUpdates = [
    'status',
    'current_phase',
    'event_date',
    'duration_hours',
    'registration_fee',
    'show_partnership_categories_with_sponsors',
    'public_checkout_enabled',
    'enabled_payment_gateways',
    'spot_registration_enabled',
    'spot_registration_fee',
    'spot_registration_payment_mode',
    'project_feedback_enabled',
    'presentation_ranking_enabled',
    'presentation_rankings_published',
    'presenting_team_id',
    'presentation_ranking_config',
    'visitor_registration_enabled',
    'visitor_payment_required',
    'visitor_fee',
    'visitor_payment_mode',
    'fee_unit',
    'squad_registration_limit',
    'abandoned_reminders_enabled',
    'abandoned_reminders_enabled_at',
    'abandoned_reminders_config',
    'completing_payment_signal_enabled',
    'min_team_size',
    'max_team_size',
    'total_prize_pool',
    'prize_status',
    'venue_name',
    'venue_address',
    'venue_zone',
    'wifi_ssid',
    'wifi_password',
    'contact_phone',
    'contact_email',
    'time_status',
    'start_at',
    'end_at',
    'registration_open_at',
    'registration_close_at',
    'submission_open_at',
    'submission_deadline',
    'documentation_submission_open_at',
    'documentation_submission_deadline',
    'live_stream_url',
    'live_stream_title',
    'live_stream_status',
    'live_stream_description',
    'certificate_template',
  ];

  const timestampFields = new Set([
    'start_at',
    'end_at',
    'registration_open_at',
    'registration_close_at',
    'submission_open_at',
    'submission_deadline',
    'documentation_submission_open_at',
    'documentation_submission_deadline',
    'abandoned_reminders_enabled_at',
  ]);

  const filteredUpdates: Record<string, unknown> = {};
  for (const key of allowedUpdates) {
    if (key in body) {
      const val = body[key];
      if (key === 'certificate_template') {
        if (!val || typeof val !== 'object' || Array.isArray(val) || JSON.stringify(val).length > 5_000_000) {
          return c.json({ success: false, error: 'Certificate template must be a valid design under 5 MB.' }, 400);
        }
        const storedTemplate = val as Record<string, any>;
        const templates = storedTemplate.participant && storedTemplate.winner
          ? [storedTemplate.participant, storedTemplate.winner]
          : [storedTemplate];
        for (const template of templates) {
        if (['primary', 'accent', 'paper'].some(color => typeof template[color] !== 'string' || !/^#[0-9a-f]{6}$/i.test(template[color]))) {
          return c.json({ success: false, error: 'Certificate theme colors must be six digit hex colors.' }, 400);
        }
        if ((template.frame !== undefined && !/^#[0-9a-f]{6}$/i.test(template.frame)) ||
          (template.borderStyle !== undefined && !['double', 'single', 'minimal'].includes(template.borderStyle)) ||
          (template.backgroundMode !== undefined && !['overlay', 'template'].includes(template.backgroundMode)) ||
          (template.themeId !== undefined && (typeof template.themeId !== 'string' || template.themeId.length > 60))) {
          return c.json({ success: false, error: 'Certificate theme options are invalid.' }, 400);
        }
        if (!Array.isArray(template.elements) || template.elements.length > 30 || template.elements.some((item: any) =>
          !item || typeof item.key !== 'string' || !Number.isFinite(item.x) || !Number.isFinite(item.y) ||
          item.x < 0 || item.x > 1200 || item.y < 0 || item.y > 850 || !Number.isFinite(item.size) || item.size < 6 || item.size > 120 ||
          (item.width !== undefined && (!Number.isFinite(item.width) || item.width < 40 || item.width > 1200)) ||
          (item.height !== undefined && (!Number.isFinite(item.height) || item.height < 12 || item.height > 700)) ||
          (item.autoExpand !== undefined && typeof item.autoExpand !== 'boolean') ||
          !['start', 'middle', 'end'].includes(item.align) || (item.text !== undefined && (typeof item.text !== 'string' || item.text.length > 5000)) ||
          (item.color !== undefined && (typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color))) ||
          (item.rotation !== undefined && (!Number.isFinite(item.rotation) || item.rotation < -180 || item.rotation > 180)) ||
          (item.letterSpacing !== undefined && (!Number.isFinite(item.letterSpacing) || item.letterSpacing < -10 || item.letterSpacing > 50)) ||
          (item.lineHeight !== undefined && (!Number.isFinite(item.lineHeight) || item.lineHeight < 1 || item.lineHeight > 200)) ||
          (item.opacity !== undefined && (!Number.isFinite(item.opacity) || item.opacity < 0 || item.opacity > 1)) ||
          (item.fontFamily !== undefined && !['Georgia', 'Arial', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'].includes(item.fontFamily)) ||
          (item.weight !== undefined && !['400', '700'].includes(item.weight)) || (item.italic !== undefined && typeof item.italic !== 'boolean'))) {
          return c.json({ success: false, error: 'Certificate layout contains invalid text positions.' }, 400);
        }
        if (template.backgroundImage && (typeof template.backgroundImage !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(template.backgroundImage))) {
          return c.json({ success: false, error: 'Certificate artwork must be an uploaded PNG, JPEG, or WebP image.' }, 400);
        }
        if (template.images !== undefined && (!Array.isArray(template.images) || template.images.length > 12 || template.images.some((image: any) =>
          !image || typeof image.key !== 'string' || typeof image.label !== 'string' || image.label.length > 100 ||
          !['logo', 'sponsor', 'signature'].includes(image.kind) || typeof image.src !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(image.src) ||
          !Number.isFinite(image.x) || !Number.isFinite(image.y) || !Number.isFinite(image.width) || !Number.isFinite(image.height) ||
          !Number.isFinite(image.opacity) || image.x < 0 || image.x > 1200 || image.y < 0 || image.y > 850 ||
          image.width < 1 || image.width > 1200 || image.height < 1 || image.height > 850 || image.opacity < 0 || image.opacity > 1))) {
          return c.json({ success: false, error: 'Certificate logo or sponsor image placement is invalid.' }, 400);
        }
        if (template.qrCode !== undefined && (!template.qrCode || typeof template.qrCode !== 'object' ||
          typeof template.qrCode.enabled !== 'boolean' || typeof template.qrCode.caption !== 'boolean' ||
          !Number.isFinite(template.qrCode.x) || !Number.isFinite(template.qrCode.y) || !Number.isFinite(template.qrCode.size) ||
          template.qrCode.x < 0 || template.qrCode.x > 1200 || template.qrCode.y < 0 || template.qrCode.y > 850 ||
          template.qrCode.size < 80 || template.qrCode.size > 400 || template.qrCode.x + template.qrCode.size > 1175 ||
          template.qrCode.y + template.qrCode.size + (template.qrCode.caption ? 22 : 0) > 810 ||
          !/^#[0-9a-f]{6}$/i.test(template.qrCode.color || '') || !/^#[0-9a-f]{6}$/i.test(template.qrCode.background || ''))) {
          return c.json({ success: false, error: 'Certificate QR code settings are invalid.' }, 400);
        }
        const imageRect = template.backgroundImageRect;
        if (imageRect && (!Number.isFinite(imageRect.x) || !Number.isFinite(imageRect.y) || !Number.isFinite(imageRect.width) || !Number.isFinite(imageRect.height) ||
          !Number.isFinite(imageRect.opacity) || imageRect.x < 0 || imageRect.x > 1200 || imageRect.y < 0 || imageRect.y > 850 ||
          imageRect.width < 1 || imageRect.width > 1200 || imageRect.height < 1 || imageRect.height > 850 || imageRect.opacity < 0 || imageRect.opacity > 1)) {
          return c.json({ success: false, error: 'Certificate artwork placement is invalid.' }, 400);
        }
        }
        filteredUpdates[key] = val;
        continue;
      }
      if (key === 'event_date') {
        const dStr = String(val).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr) || isNaN(new Date(`${dStr}T12:00:00Z`).getTime())) {
          return c.json({ success: false, error: 'Invalid event_date: must be a valid calendar date in YYYY-MM-DD format.' }, 400);
        }
        filteredUpdates[key] = dStr;
      } else if (timestampFields.has(key) && val !== null && val !== undefined && val !== '') {
        try {
          filteredUpdates[key] = parseToTimestamptz(String(val));
        } catch (err: any) {
          return c.json({ success: false, error: err.message }, 400);
        }
      } else if (timestampFields.has(key) && (val === null || val === '')) {
        filteredUpdates[key] = null;
      } else {
        filteredUpdates[key] = val;
      }
    }
  }

  if ('squad_registration_limit' in filteredUpdates) {
    const error = registrationLimitError(filteredUpdates.squad_registration_limit);
    if (error) return c.json({ success: false, error }, 400);
  }

  // Verify event-time invariants across current config and incoming updates
  const currentConfig = await db.getEventConfig(editionSlug);
  const submissionStart = 'submission_open_at' in filteredUpdates ? filteredUpdates.submission_open_at : currentConfig.submission_open_at;
  const submissionEnd = 'submission_deadline' in filteredUpdates ? filteredUpdates.submission_deadline : currentConfig.submission_deadline;
  if (('submission_open_at' in filteredUpdates || 'submission_deadline' in filteredUpdates) && Boolean(submissionStart) !== Boolean(submissionEnd)) {
    return c.json({ success: false, error: 'Set both the submission start and end times, or clear both.' }, 400);
  }
  if (submissionStart && submissionEnd && new Date(String(submissionStart)).getTime() >= new Date(String(submissionEnd)).getTime()) {
    return c.json({ success: false, error: 'The submission end time must be later than the start time.' }, 400);
  }
  const documentationStart = 'documentation_submission_open_at' in filteredUpdates ? filteredUpdates.documentation_submission_open_at : currentConfig.documentation_submission_open_at;
  const documentationEnd = 'documentation_submission_deadline' in filteredUpdates ? filteredUpdates.documentation_submission_deadline : currentConfig.documentation_submission_deadline;
  if (('documentation_submission_open_at' in filteredUpdates || 'documentation_submission_deadline' in filteredUpdates) && Boolean(documentationStart) !== Boolean(documentationEnd)) {
    return c.json({ success: false, error: 'Set both documentation submission start and end times, or clear both.' }, 400);
  }
  if (documentationStart && documentationEnd && new Date(String(documentationStart)).getTime() >= new Date(String(documentationEnd)).getTime()) {
    return c.json({ success: false, error: 'The documentation submission end time must be later than its start time.' }, 400);
  }
  if (documentationEnd && submissionStart && new Date(String(documentationEnd)).getTime() > new Date(String(submissionStart)).getTime()) {
    return c.json({ success: false, error: 'Phase 1 documentation must end before Phase 2 project links begin.' }, 400);
  }
  if ('squad_registration_limit' in filteredUpdates && !('squad_registration_limit' in currentConfig)) {
    return c.json({ success: false, error: 'Apply the registration-capacity migration before updating this setting.' }, 503);
  }
  if ('live_stream_status' in filteredUpdates && filteredUpdates.live_stream_status !== null) {
    const rawStatus = String(filteredUpdates.live_stream_status).toLowerCase().trim();
    if (!['live', 'standby', 'offline'].includes(rawStatus)) {
      return c.json({ success: false, error: "live_stream_status must be 'live', 'standby', or 'offline'." }, 400);
    }
    filteredUpdates.live_stream_status = rawStatus;
  }
  if ('live_stream_url' in filteredUpdates) {
    filteredUpdates.live_stream_url = filteredUpdates.live_stream_url ? String(filteredUpdates.live_stream_url).trim() : '';
  }
  if ('live_stream_title' in filteredUpdates) {
    filteredUpdates.live_stream_title = filteredUpdates.live_stream_title ? String(filteredUpdates.live_stream_title).trim() : '';
  }
  if ('live_stream_description' in filteredUpdates) {
    filteredUpdates.live_stream_description = filteredUpdates.live_stream_description ? String(filteredUpdates.live_stream_description).trim() : '';
  }
  if ('public_checkout_enabled' in filteredUpdates && typeof filteredUpdates.public_checkout_enabled !== 'boolean') {
    return c.json({ success: false, error: 'public_checkout_enabled must be a boolean.' }, 400);
  }
  if ('show_partnership_categories_with_sponsors' in filteredUpdates
    && typeof filteredUpdates.show_partnership_categories_with_sponsors !== 'boolean') {
    return c.json({ success: false, error: 'show_partnership_categories_with_sponsors must be a boolean.' }, 400);
  }
  if ('enabled_payment_gateways' in filteredUpdates) {
    const gateways = filteredUpdates.enabled_payment_gateways;
    if (!Array.isArray(gateways) || gateways.some((gateway) => gateway !== 'razorpay' && gateway !== 'cashfree')) {
      return c.json({ success: false, error: 'enabled_payment_gateways may contain only razorpay and cashfree.' }, 400);
    }
    filteredUpdates.enabled_payment_gateways = [...new Set(gateways)];
  }
  const nextPublicCheckoutEnabled = 'public_checkout_enabled' in filteredUpdates
    ? filteredUpdates.public_checkout_enabled === true
    : currentConfig.public_checkout_enabled === true;
  const nextEnabledGateways = 'enabled_payment_gateways' in filteredUpdates
    ? filteredUpdates.enabled_payment_gateways as string[]
    : Array.isArray(currentConfig.enabled_payment_gateways) ? currentConfig.enabled_payment_gateways : [];
  if (nextPublicCheckoutEnabled && nextEnabledGateways.length === 0) {
    return c.json({ success: false, error: 'Select at least one payment gateway before enabling public checkout.' }, 400);
  }
  const nextTimeStatus = 'time_status' in filteredUpdates ? filteredUpdates.time_status : currentConfig.time_status;
  const nextStartAt = 'start_at' in filteredUpdates ? filteredUpdates.start_at : currentConfig.start_at;
  const nextEndAt = 'end_at' in filteredUpdates ? filteredUpdates.end_at : currentConfig.end_at;
  const nextDuration = 'duration_hours' in filteredUpdates ? Number(filteredUpdates.duration_hours) : Number(currentConfig.duration_hours || 24);
  const nextRegistrationOpenAt = 'registration_open_at' in filteredUpdates
    ? filteredUpdates.registration_open_at
    : currentConfig.registration_open_at;
  const nextRegistrationCloseAt = 'registration_close_at' in filteredUpdates
    ? filteredUpdates.registration_close_at
    : currentConfig.registration_close_at;

  if (nextRegistrationOpenAt && nextRegistrationCloseAt) {
    const registrationOpenTime = new Date(String(nextRegistrationOpenAt)).getTime();
    const registrationCloseTime = new Date(String(nextRegistrationCloseAt)).getTime();
    if (!Number.isFinite(registrationOpenTime) || !Number.isFinite(registrationCloseTime) || registrationCloseTime <= registrationOpenTime) {
      return c.json({
        success: false,
        error: 'Invalid registration window: registration_close_at must be after registration_open_at.',
      }, 400);
    }
  }

  if (nextTimeStatus === 'tba') {
    if (nextStartAt !== null || nextEndAt !== null) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: TBA time status requires both start_at and end_at to be NULL.'
      }, 400);
    }
  } else if (nextTimeStatus === 'confirmed') {
    if (!nextStartAt || !nextEndAt) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: Confirmed time status requires both start_at and end_at timestamps.'
      }, 400);
    }
    const startTime = new Date(String(nextStartAt)).getTime();
    const endTime = new Date(String(nextEndAt)).getTime();
    if (isNaN(startTime) || isNaN(endTime)) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: start_at and end_at must be valid timestamps.'
      }, 400);
    }
    if (endTime <= startTime) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: end_at must be strictly after start_at.'
      }, 400);
    }
    const diffHours = (endTime - startTime) / (1000 * 60 * 60);
    if (Math.abs(diffHours - nextDuration) > 0.001) {
      return c.json({
        success: false,
        error: `Invalid event time configuration: Interval between start_at and end_at (${diffHours} hours) must exactly match duration_hours (${nextDuration} hours).`
      }, 400);
    }
  }

  try {
    const prevLimit = currentConfig.squad_registration_limit ?? null;
    const newLimit = filteredUpdates.squad_registration_limit !== undefined
      ? filteredUpdates.squad_registration_limit
      : prevLimit;

    if (filteredUpdates.abandoned_reminders_enabled === true && currentConfig.abandoned_reminders_enabled !== true && !filteredUpdates.abandoned_reminders_enabled_at) {
      filteredUpdates.abandoned_reminders_enabled_at = new Date().toISOString();
    } else if (filteredUpdates.abandoned_reminders_enabled === false) {
      filteredUpdates.abandoned_reminders_enabled_at = null;
    }

    const updated = await db.updateConfig(editionSlug, filteredUpdates);

    // If the limit was raised or opened, notify waitlisted builders
    if (newLimit !== null && (prevLimit === null || Number(newLimit) > Number(prevLimit))) {
      try {
        const reminderService = new ReminderService(c.env);
        await reminderService.notifyWaitlistedUsers(editionSlug);
      } catch (notifyErr: any) {
        console.warn('[AdminRoute] Failed to notify waitlist upon limit raise:', notifyErr.message);
      }
    }

    return c.json({
      success: true,
      message: 'Event configuration updated successfully.',
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Failed to update event config:', err.message);
    return c.json({ success: false, error: err.message || 'Failed to update event configuration.' }, 500);
  }
};

adminRouter.patch('/config', handleUpdateEventConfig);
adminRouter.put('/config', handleUpdateEventConfig);
adminRouter.post('/config', handleUpdateEventConfig);

/**
 * GET /api/admin/unpaid-registrations
 * Read unpaid registrations, abandonment feedback summary, and waitlist counts
 */
adminRouter.get('/unpaid-registrations', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  const [capacity, unpaid, waitlist, feedbackSummary] = await Promise.all([
    db.getRegistrationCapacity(editionSlug),
    db.getUnpaidRegistrations(editionSlug),
    db.getWaitlist(editionSlug),
    db.getAbandonmentFeedbackSummary(editionSlug),
  ]);

  const unpaidItems = unpaid.map((t: any) => ({
    id: t.id,
    teamName: t.team_name,
    captainName: t.captain_name,
    captainEmail: t.captain_email,
    captainPhone: t.captain_phone,
    status: t.status,
    registeredAt: t.created_at,
    checkoutStartedAt: t.checkout_started_at || t.created_at,
    remindersSentCount: Number(t.reminders_sent_count || 0),
    lastReminderSentAt: t.last_reminder_sent_at || null,
    unsubscribed: Boolean(t.unsubscribed_from_reminders),
  }));

  const waitingCount = waitlist.filter((w: any) => w.status === 'waiting').length;

  return c.json({
    success: true,
    counts: {
      confirmed: capacity.confirmed,
      unpaid: unpaidItems.length,
      waitlisted: waitingCount,
      limit: capacity.limit,
      remaining: capacity.remaining,
      percentFilled: capacityPercentFilled(capacity),
    },
    unpaid: unpaidItems,
    waitlist: waitlist.map((w: any) => ({
      id: w.id,
      name: w.name,
      email: w.email,
      phone: w.phone,
      squadDetails: w.squad_details,
      status: w.status,
      notifiedAt: w.notified_at,
      createdAt: w.created_at,
    })),
    feedbackSummary,
  });
});

/**
 * POST /api/admin/unpaid-registrations/:id/remind
 * Trigger immediate reminder email for an unpaid squad
 */
adminRouter.post('/unpaid-registrations/:id/remind', async (c) => {
  const teamId = c.req.param('id');
  const reminderService = new ReminderService(c.env);

  try {
    const result = await reminderService.sendManualReminder(teamId);
    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to send reminder' }, 400);
  }
});

/**
 * POST /api/admin/waitlist/notify
 * Manually trigger waitlist opening notifications
 */
adminRouter.post('/waitlist/notify', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const reminderService = new ReminderService(c.env);

  try {
    const result = await reminderService.notifyWaitlistedUsers(editionSlug);
    return c.json({ success: true, notifiedCount: result.count });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to notify waitlist' }, 500);
  }
});

/**
 * POST /api/admin/reminders/process
 * Manually trigger batch processing of abandoned reminders
 */
adminRouter.post('/reminders/process', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const reminderService = new ReminderService(c.env);

  try {
    const result = await reminderService.processAbandonedReminders(editionSlug);
    return c.json({ success: true, ...result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to process reminders' }, 500);
  }
});

/**
 * POST /api/admin/reminders/include-existing
 * One-time action to include pre-existing unpaid registrations into the reminder sequence
 */
adminRouter.post('/reminders/include-existing', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    // Setting abandoned_reminders_enabled_at to epoch 0 includes all existing unpaid registrations
    const updated = await db.updateConfig(editionSlug, {
      abandoned_reminders_enabled: true,
      abandoned_reminders_enabled_at: '1970-01-01T00:00:00.000Z',
    });

    const unpaid = await db.getUnpaidRegistrations(editionSlug);
    return c.json({
      success: true,
      message: 'Existing unpaid registrations are now included in the reminder sequence.',
      includedSquadsCount: unpaid.length,
      config: updated,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to include existing registrations' }, 500);
  }
});

/**
 * Export participant directory as CSV
 */
adminRouter.get('/export/csv', async (c) => {
  const db = new DatabaseService(c.env);
  const teams = await db.listRegistrations();

  const rows = [
    ['Team Name', 'Solution Medium', 'Team Status', 'Member Name', 'Member Email', 'Member Phone', 'College', 'Degree', 'Grad Year', 'Is Captain', 'UTM Source', 'UTM Medium', 'UTM Campaign', 'Initial Referrer', 'Referred By Code'].join(','),
  ];

  for (const team of teams as any[]) {
    for (const p of team.participants || []) {
      rows.push([
        `"${team.team_name.replace(/"/g, '""')}"`,
        `"${team.solution_medium}"`,
        `"${team.status}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.email}"`,
        `"${p.phone}"`,
        `"${(p.college || '').replace(/"/g, '""')}"`,
        `"${(p.degree || '').replace(/"/g, '""')}"`,
        p.graduation_year,
        p.is_captain ? 'YES' : 'NO',
        `"${(team.utm_source || '').replace(/"/g, '""')}"`,
        `"${(team.utm_medium || '').replace(/"/g, '""')}"`,
        `"${(team.utm_campaign || '').replace(/"/g, '""')}"`,
        `"${(team.initial_referrer || '').replace(/"/g, '""')}"`,
        `"${(team.referred_by_code || '').replace(/"/g, '""')}"`,
      ].join(','));
    }
  }

  return c.text(rows.join('\n'), 200, {
    'Content-Type': 'text/csv; charset=UTF-8',
    'Content-Disposition': 'attachment; filename="vayuthon_participants.csv"',
  });
});

/**
 * Acquisition & Traffic Source Attribution Summary
 * GET /api/admin/attribution/summary
 */
adminRouter.get('/attribution/summary', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const editionSlug = c.req.query('editionSlug') || c.env.EDITION_SLUG || '2026';
    const summary = await db.getAttributionSummary(editionSlug);
    return c.json({ success: true, ...summary });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load attribution summary' }, 500);
  }
});

/**
 * Export DPDP Act 2023 Compliant Sponsor Talent Directory as CSV
 * Strictly limited to candidates who explicitly provided affirmative consent (share_with_sponsors = true)
 * GET /api/admin/export/sponsor-talent/csv
 */
adminRouter.get('/export/sponsor-talent/csv', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.req.query('editionSlug') || undefined;
  const csvContent = await db.exportSponsorTalentDirectory(editionSlug);

  return c.text(csvContent, 200, {
    'Content-Type': 'text/csv; charset=UTF-8',
    'Content-Disposition': 'attachment; filename="vayuthon_2026_talent_directory.csv"',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
});

/**
 * List all users with role assignments
 * GET /api/admin/users
 */
adminRouter.get('/users', requireAuth(['super_admin']), async (c) => {
  const db = new DatabaseService(c.env);
  const profiles = await db.listAllUsers();

  return c.json({
    success: true,
    totalUsers: profiles.length,
    users: profiles.map((p: any) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      role: p.role,
      phone: p.phone,
      organization: p.organization,
      createdAt: p.created_at,
    })),
  });
});

/**
 * Promote or update a user's role
 * PATCH /api/admin/users/:id/role
 */
adminRouter.patch('/users/:id/role', requireAuth(['super_admin']), async (c) => {
  const userId = c.req.param('id');
  if (!userId) {
    return c.json({ success: false, error: 'Missing user ID' }, 400);
  }
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const validRoles = ['super_admin', 'admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'];
  if (!body.role || !validRoles.includes(body.role)) {
    return c.json(
      {
        success: false,
        error: `Invalid role specified. Allowed roles: [${validRoles.join(', ')}]`,
      },
      400
    );
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateUserRole(userId, body.role);
    return c.json({
      success: true,
      message: `User role updated to ${body.role}`,
      user: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating user role:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Create a staff account directly from the admin workspace.
 * Email delivery is intentionally not implied here: the admin sets a temporary
 * password and can share it through their approved event communication channel.
 */
adminRouter.post('/staff', requireAuth(['super_admin']), async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const allowedRoles = ['super_admin', 'admin', 'judge', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'captain', 'participant'];
  const coordinatorWorkstreams = ['operations', 'content', 'both'];
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || fullName.length < 2 || password.length < 8 || !allowedRoles.includes(body.role)) {
    return c.json({ success: false, error: 'Provide a name, valid email, temporary password (8+ characters), and a valid role.' }, 400);
  }
  if (body.role === 'coordinator' && body.coordinatorWorkstream && !coordinatorWorkstreams.includes(body.coordinatorWorkstream)) {
    return c.json({ success: false, error: 'Invalid coordinator workstream.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const result = await db.signUpUser({
      email,
      password,
      fullName,
      role: body.role,
      phone: typeof body.phone === 'string' ? body.phone.trim() : undefined,
      organization: typeof body.organization === 'string' ? body.organization.trim() : undefined,
    });
    if (body.role === 'coordinator') {
      const workstream = body.coordinatorWorkstream;
      const canManageOperations = workstream !== 'content';
      const canManageContent = workstream === 'content' || workstream === 'both';
      await db.setCoordinatorCapabilities(result.user.id, { canManageOperations, canManageContent });
    }
    return c.json({
      success: true,
      message: `${body.role} account added successfully. Share the temporary password securely.`,
      user: result.user,
    }, 201);
  } catch (err: any) {
    const message = err.message || 'Unable to add staff account';
    return c.json({ success: false, error: message }, message.includes('already') ? 409 : 400);
  }
});

adminRouter.get('/coordinator-operations', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const [operations, profiles] = await Promise.all([db.listCoordinatorOperations(c.env.EDITION_SLUG || '2026'), db.listAllUsers()]);
    const coordinatorProfiles = profiles.filter((profile: any) => profile.role === 'coordinator');
    const capabilities = await db.listCoordinatorCapabilities(coordinatorProfiles.map((profile: any) => profile.id));
    const coordinators = coordinatorProfiles.map((profile: any) => ({ id: profile.id, fullName: profile.full_name, email: profile.email, ...capabilities[profile.id] }));
    return c.json({ success: true, coordinators, ...operations });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load coordinator operations.' }, 500); }
});

adminRouter.put('/coordinator-capabilities/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const canManageOperations = body?.canManageOperations === true;
  const canManageContent = body?.canManageContent === true;
  if (!canManageOperations && !canManageContent) return c.json({ success: false, error: 'Select at least one coordinator workstream.' }, 400);
  try {
    const db = new DatabaseService(c.env);
    const profile = await db.getProfile(c.req.param('id'));
    if (!profile || profile.role !== 'coordinator') return c.json({ success: false, error: 'Capabilities can only be set for a coordinator.' }, 400);
    const capabilities = await db.setCoordinatorCapabilities(c.req.param('id'), { canManageOperations, canManageContent });
    return c.json({ success: true, capabilities });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update coordinator capabilities.' }, 500); }
});

adminRouter.post('/coordinator-assignments', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const assignmentType = body?.assignmentType;
  const coordinatorId = typeof body?.coordinatorId === 'string' && body.coordinatorId ? body.coordinatorId : null;
  const zone = typeof body?.zone === 'string' ? body.zone.trim().slice(0, 120) : '';
  const instructions = typeof body?.instructions === 'string' ? body.instructions.trim() : '';
  const shiftStart = typeof body?.shiftStart === 'string' && body.shiftStart ? body.shiftStart : null;
  const shiftEnd = typeof body?.shiftEnd === 'string' && body.shiftEnd ? body.shiftEnd : null;
  if (!['zone', 'shift', 'session', 'volunteers', 'resources', 'announcements'].includes(assignmentType) || instructions.length < 3 || instructions.length > 1500 || (shiftStart && Number.isNaN(Date.parse(shiftStart))) || (shiftEnd && Number.isNaN(Date.parse(shiftEnd))) || (shiftStart && shiftEnd && Date.parse(shiftEnd) <= Date.parse(shiftStart))) return c.json({ success: false, error: 'Provide a task type, valid instructions, and valid shift times.' }, 400);
  try {
    const db = new DatabaseService(c.env);
    if (coordinatorId) { const profile = await db.getProfile(coordinatorId); const capabilities = await db.getCoordinatorCapabilities(coordinatorId); if (!profile || profile.role !== 'coordinator' || !capabilities.can_manage_operations) return c.json({ success: false, error: 'Tasks can only be assigned to an operations coordinator.' }, 400); }
    const assignment = await db.createCoordinatorAssignment({ editionSlug: c.env.EDITION_SLUG || '2026', coordinatorId, assignmentType, zone, shiftStart, shiftEnd, instructions, createdBy: c.get('user').id });
    return c.json({ success: true, assignment }, 201);
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to create assignment.' }, 500); }
});

adminRouter.patch('/coordinator-assignments/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const coordinatorId = typeof body?.coordinatorId === 'string' && body.coordinatorId ? body.coordinatorId : null;
  try {
    const db = new DatabaseService(c.env);
    if (coordinatorId) { const profile = await db.getProfile(coordinatorId); const capabilities = await db.getCoordinatorCapabilities(coordinatorId); if (!profile || profile.role !== 'coordinator' || !capabilities.can_manage_operations) return c.json({ success: false, error: 'Tasks can only be reassigned to an operations coordinator.' }, 400); }
    const assignment = await db.reassignCoordinatorAssignment(c.req.param('id'), coordinatorId);
    if (!assignment) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true, assignment });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update task assignment.' }, 500); }
});

adminRouter.delete('/coordinator-assignments/:id', async (c) => {
  try {
    const removed = await new DatabaseService(c.env).removeCoordinatorAssignment(c.req.param('id'));
    if (!removed) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to delete task.' }, 500); }
});

adminRouter.patch('/coordinator-incidents/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const status = body?.status;
  const resolutionNote = typeof body?.resolutionNote === 'string' ? body.resolutionNote.trim() : '';
  if (!['open', 'in_progress', 'resolved'].includes(status) || resolutionNote.length > 1000) return c.json({ success: false, error: 'Provide a valid incident status and optional resolution note.' }, 400);
  try {
    const incident = await new DatabaseService(c.env).updateOperationalIncident(c.req.param('id'), { status, resolution_note: resolutionNote || null });
    if (!incident) return c.json({ success: false, error: 'Incident not found.' }, 404);
    return c.json({ success: true, incident });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update incident.' }, 500); }
});

// ============================================================================
// Squad Complaints & Coordinator Disciplinary Actions
// ============================================================================

adminRouter.get('/complaints', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const status = c.req.query('status') || undefined;
    const category = c.req.query('category') || undefined;
    const severity = c.req.query('severity') || undefined;
    const complaints = await db.listAdminComplaints(c.env.EDITION_SLUG || '2026', { status, category, severity });
    return c.json({ success: true, complaints });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to list complaints.' }, 500);
  }
});

adminRouter.patch('/complaints/:id', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parsed = UpdateSquadComplaintSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid complaint updates.' }, 400);
  }

  try {
    const db = new DatabaseService(c.env);
    if (parsed.data.assignedCoordinatorId) {
      const coordinator = await db.getProfile(parsed.data.assignedCoordinatorId);
      if (!coordinator || coordinator.role !== 'coordinator') {
        return c.json({ success: false, error: 'Target assignee must be an active coordinator.' }, 400);
      }
    }

    const complaint = await db.updateSquadComplaint(c.req.param('id'), parsed.data);
    if (!complaint) return c.json({ success: false, error: 'Complaint not found.' }, 404);
    return c.json({ success: true, complaint });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to update complaint.' }, 500);
  }
});

adminRouter.post('/coordinators/:id/action', async (c) => {
  const adminUser = c.get('user');
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parsed = RecordCoordinatorActionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid coordinator action data.' }, 400);
  }

  try {
    const db = new DatabaseService(c.env);
    const coordinatorId = c.req.param('id');
    const profile = await db.getProfile(coordinatorId);
    if (!profile) return c.json({ success: false, error: 'Coordinator profile not found.' }, 404);

    // Apply immediate state mutations based on action type
    if (parsed.data.actionType === 'role_downgrade') {
      await db.updateProfile(coordinatorId, { role: 'volunteer' });
    } else if (parsed.data.actionType === 'deactivate') {
      await db.setCoordinatorCapabilities(coordinatorId, { canManageOperations: false, canManageContent: false });
    }

    const action = await db.recordCoordinatorAction({
      editionSlug: c.env.EDITION_SLUG || '2026',
      coordinatorId,
      adminId: adminUser.id,
      actionType: parsed.data.actionType,
      reason: parsed.data.reason,
      complaintId: parsed.data.complaintId,
      newZone: parsed.data.newZone,
      metadata: parsed.data.metadata,
    });

    return c.json({ success: true, action }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to record coordinator action.' }, 500);
  }
});

adminRouter.get('/coordinator-actions', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const coordinatorId = c.req.query('coordinatorId') || undefined;
    const actions = await db.listCoordinatorActions(c.env.EDITION_SLUG || '2026', coordinatorId);
    return c.json({ success: true, actions });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load coordinator actions.' }, 500);
  }
});

/** Assign an individual mentor or jury member to a squad. */
adminRouter.post('/assignments', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const assignmentType = body.assignmentType;
  if (typeof body.teamId !== 'string' || (typeof body.staffId !== 'string' && typeof body.staffEmail !== 'string') || !['mentor', 'jury'].includes(assignmentType)) {
    return c.json({ success: false, error: 'teamId, staffId (or staffEmail), and assignmentType (mentor or jury) are required.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const profile = typeof body.staffId === 'string'
      ? await db.getProfile(body.staffId)
      : await db.getProfileByEmail(body.staffEmail);
    const expectedRole = assignmentType === 'jury' ? 'judge' : 'mentor';
    if (!profile || profile.role !== expectedRole) {
      return c.json({ success: false, error: `Only a ${expectedRole} account can receive this assignment.` }, 400);
    }
    const assignment = await db.assignStaffToTeam(body.teamId, profile.id, assignmentType, c.get('user').id);
    return c.json({ success: true, assignment });
  } catch (err: any) {
    console.error('[AdminRoute] Error assigning staff:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/** Remove a mentor or jury assignment from a squad. */
adminRouter.delete('/assignments/:teamId/:staffId/:assignmentType', async (c) => {
  const { teamId, staffId, assignmentType } = c.req.param();
  if (!['mentor', 'jury'].includes(assignmentType)) {
    return c.json({ success: false, error: 'assignmentType must be mentor or jury.' }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    await db.removeStaffAssignment(teamId, staffId, assignmentType as 'mentor' | 'jury');
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/config
 * Read complete operational config for admin editor
 */
adminRouter.get('/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  return c.json({ success: true, config: cfg });
});

// ============================================================================
// ADMIN SCHEDULE ENDPOINTS
// ============================================================================

adminRouter.get('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const items = await db.getSchedule(editionSlug, true);
  return c.json({ success: true, schedule: items });
});

adminRouter.post('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const item = await db.createScheduleItem(editionSlug, body);
  return c.json({ success: true, item }, 201);
});

const handleUpdateSchedule = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateScheduleItem(id, body);
  return c.json({ success: true, item: updated });
};
adminRouter.put('/schedule/:id', handleUpdateSchedule);
adminRouter.patch('/schedule/:id', handleUpdateSchedule);

adminRouter.delete('/schedule/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteScheduleItem(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN PRIZES ENDPOINTS
// ============================================================================

adminRouter.get('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const prizes = await db.getPrizes(editionSlug, true);
  return c.json({ success: true, prizes });
});

adminRouter.post('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const prize = await db.createPrize(editionSlug, body);
  return c.json({ success: true, prize }, 201);
});

const handleUpdatePrize = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updatePrize(id, body);
  return c.json({ success: true, prize: updated });
};
adminRouter.put('/prizes/:id', handleUpdatePrize);
adminRouter.patch('/prizes/:id', handleUpdatePrize);

adminRouter.delete('/prizes/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deletePrize(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN SPONSORS ENDPOINTS
// ============================================================================

adminRouter.get('/sponsors', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const sponsors = await db.getSponsors(editionSlug, true);
  return c.json({ success: true, sponsors });
});

adminRouter.get('/sponsor-inquiries', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const inquiries = await db.getPublicInquiries(editionSlug, 'sponsorship');
  return c.json({ success: true, inquiries });
});

adminRouter.post('/sponsors', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  let body: Record<string, unknown>;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed sponsor payload.' }, 400); }
  const db = new DatabaseService(c.env);
  try {
    const sponsor = await db.createSponsor(editionSlug, sponsorPayload(body));
    return c.json({ success: true, sponsor }, 201);
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to create sponsor.' }, 400);
  }
});

const handleUpdateSponsor = async (c: any) => {
  const id = c.req.param('id');
  let body: Record<string, unknown>;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed sponsor payload.' }, 400); }
  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateSponsor(id, sponsorPayload(body, true));
    return c.json({ success: true, sponsor: updated });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to update sponsor.' }, 400);
  }
};
adminRouter.put('/sponsors/:id', handleUpdateSponsor);
adminRouter.patch('/sponsors/:id', handleUpdateSponsor);

adminRouter.delete('/sponsors/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteSponsor(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN RULES & GUIDELINES ENDPOINTS
// ============================================================================

adminRouter.get('/rules', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const rules = await db.getRules(editionSlug, true);
  return c.json({ success: true, rules });
});

adminRouter.post('/rules', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const rule = await db.createRule(editionSlug, body);
  return c.json({ success: true, rule }, 201);
});

const handleUpdateRule = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateRule(id, body);
  return c.json({ success: true, rule: updated });
};
adminRouter.put('/rules/:id', handleUpdateRule);
adminRouter.patch('/rules/:id', handleUpdateRule);

adminRouter.delete('/rules/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteRule(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN ANNOUNCEMENTS ENDPOINTS
// ============================================================================

adminRouter.get('/announcements', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const announcements = await db.getAnnouncements(editionSlug, true);
  return c.json({ success: true, announcements });
});

adminRouter.post('/announcements', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const announcement = await db.createAnnouncement(editionSlug, body);
  return c.json({ success: true, announcement }, 201);
});

const handleUpdateAnnouncement = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateAnnouncement(id, body);
  return c.json({ success: true, announcement: updated });
};
adminRouter.put('/announcements/:id', handleUpdateAnnouncement);
adminRouter.patch('/announcements/:id', handleUpdateAnnouncement);

adminRouter.delete('/announcements/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteAnnouncement(id);
  return c.json({ success: deleted });
});

/**
 * GET /api/admin/presentation
 * Returns comprehensive presentation control overview
 */
adminRouter.get('/presentation', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const overview = await db.getAdminPresentationOverview(editionSlug);
    return c.json({ success: true, ...overview });
  } catch (err: any) {
    console.error('[AdminRoute] Error fetching presentation overview:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/presentation/set-presenting
 * Sets or clears the active presenting squad
 */
adminRouter.post('/presentation/set-presenting', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));
  const rawTeamId = body.teamId ?? body.presentingTeamId;
  const teamId = rawTeamId ? String(rawTeamId) : null;

  try {
    const updated = await db.updateConfig(editionSlug, { presenting_team_id: teamId });
    return c.json({
      success: true,
      message: teamId ? 'Squad set as active presenter.' : 'Presentation concluded.',
      presentingTeamId: teamId,
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error setting presenting squad:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/presentation/config
 * Updates presentation configuration (enabled toggle, scale min/max, criteria, feedback)
 */
adminRouter.patch('/presentation/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));

  const updates: Record<string, unknown> = {};
  if ('enabled' in body) {
    updates.presentation_ranking_enabled = Boolean(body.enabled);
  }
  if ('published' in body) {
    updates.presentation_rankings_published = Boolean(body.published);
  }
  if ('presentingTeamId' in body) {
    updates.presenting_team_id = body.presentingTeamId ? String(body.presentingTeamId) : null;
  }
  if ('config' in body && body.config && typeof body.config === 'object') {
    updates.presentation_ranking_config = body.config;
  }

  try {
    const updated = await db.updateConfig(editionSlug, updates);
    return c.json({
      success: true,
      message: 'Presentation ranking configuration updated.',
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating presentation config:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/presentation/publish
 * Publishes or unpublishes final presentation peer scores
 */
adminRouter.post('/presentation/publish', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));
  const published = body.published !== undefined ? Boolean(body.published) : true;

  try {
    const updated = await db.updateConfig(editionSlug, { presentation_rankings_published: published });
    return c.json({
      success: true,
      message: published ? 'Presentation rankings published successfully.' : 'Presentation rankings embargoed.',
      published,
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error publishing presentation rankings:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/presentation/leaderboard
 * Returns complete presentation results
 */
adminRouter.get('/presentation/leaderboard', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const cfg = await db.getEventConfig(editionSlug);
    const wasPublished = Boolean(cfg.presentation_rankings_published);
    if (!wasPublished) {
      cfg.presentation_rankings_published = true;
    }
    const res = await db.getPublishedPresentationResults(editionSlug);
    if (!wasPublished) {
      cfg.presentation_rankings_published = false;
    }
    return c.json({ success: true, published: wasPublished, results: res.results });
  } catch (err: any) {
    console.error('[AdminRoute] Error fetching admin leaderboard:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ============================================================================
// MULTI-STAGE & STAGE JURY ENDPOINTS
// ============================================================================

/**
 * GET /api/admin/stages
 * Lists all presentation stages, venues, assigned judges, and currently active presenter
 */
adminRouter.get('/stages', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const stages = await db.listPresentationStages(editionSlug);
    return c.json({ success: true, stages });
  } catch (err: any) {
    console.error('[AdminRoute] Error listing presentation stages:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/stages
 * Creates a new physical or virtual stage/venue
 */
adminRouter.post('/stages', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }

  const parseResult = CreateStageSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  try {
    const stage = await db.createPresentationStage(editionSlug, parseResult.data);
    return c.json({ success: true, stage }, 201);
  } catch (err: any) {
    console.error('[AdminRoute] Error creating stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/stages/:id
 * Updates stage details, active team presenter, status, or assigned jury panel
 */
adminRouter.patch('/stages/:id', async (c) => {
  const stageId = c.req.param('id');
  const db = new DatabaseService(c.env);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }

  const parseResult = UpdateStageSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  try {
    const updated = await db.updatePresentationStage(stageId, parseResult.data);
    return c.json({ success: true, stage: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * DELETE /api/admin/stages/:id
 * Deletes a presentation stage
 */
adminRouter.delete('/stages/:id', async (c) => {
  const stageId = c.req.param('id');
  const db = new DatabaseService(c.env);
  try {
    const deleted = await db.deletePresentationStage(stageId);
    return c.json({ success: deleted });
  } catch (err: any) {
    console.error('[AdminRoute] Error deleting stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/presentation/master-scoresheet
 * Compiles raw score metrics (Jury 100-pt rubric + Peer 1-10 ballots) across all stages and teams
 */
adminRouter.get('/presentation/master-scoresheet', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const masterData = await db.getMasterPresentationScoreSheet(editionSlug);
    return c.json({ success: true, ...masterData });
  } catch (err: any) {
    console.error('[AdminRoute] Error compiling master score sheet:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/judges/expertise
 * List all judges with their assigned expertise domains
 */
adminRouter.get('/judges/expertise', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const judges = await db.listJudgesWithExpertise(editionSlug);
    return c.json({ success: true, total: judges.length, judges });
  } catch (err: any) {
    console.error('[AdminRoute] Error listing judges expertise:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PUT /api/admin/judges/:id/expertise
 * Assign or update expertise domains for a judge
 */
const handleUpdateJudgeExpertise = async (c: any) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const judgeId = c.req.param('id') || body?.judgeId;
  if (!judgeId) {
    return c.json({ success: false, error: 'judgeId parameter is required' }, 400);
  }

  const parseResult = UpdateJudgeExpertiseSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateJudgeExpertise(judgeId, parseResult.data.domains);
    return c.json({ success: true, message: 'Judge expertise domains updated.', judge: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating judge expertise:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
};

adminRouter.put('/judges/:id/expertise', handleUpdateJudgeExpertise);
adminRouter.put('/judges/expertise', handleUpdateJudgeExpertise);

/**
 * PUT /api/admin/teams/:id/domains
 * Update squad domain tags and table number
 */
adminRouter.put('/teams/:id/domains', async (c) => {
  const teamId = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = UpdateSquadDomainsSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateSquadDomains(teamId, parseResult.data);
    return c.json({ success: true, message: 'Squad domain tags and table updated.', team: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating squad domains:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/judging/auto-assign
 * Run the deterministic domain-matched judge assignment engine
 */
adminRouter.post('/judging/auto-assign', async (c) => {
  const user = c.get('user');
  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parseResult = AutoAssignJudgesSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const result = await db.autoAssignDomainJudges(editionSlug, parseResult.data, user.id);
    return c.json({
      ...result,
      success: true,
      message: `Assigned ${result.newAssignmentsCount} judge evaluation slots across squads.`,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Auto-assign error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/judging/matrix
 * Retrieve complete judging assignment matrix with expertise matching and evaluation status
 */
adminRouter.get('/judging/matrix', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const matrixData = await db.getJudgingMatrix(editionSlug);
    return c.json({ success: true, ...matrixData });
  } catch (err: any) {
    console.error('[AdminRoute] Matrix error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/scoring/leaderboard
 * Computes unified global leaderboard across all rooms and venues with calibration and tie-breaks
 */
adminRouter.get('/scoring/leaderboard', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const result = await db.getGlobalLeaderboard(editionSlug);
    return c.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[AdminRoute] Leaderboard error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/scoring/top3
 * Global Top 5 preview, podium prizes mapping, and readiness checks
 */
adminRouter.get('/scoring/top3', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const result = await db.getGlobalTop3(editionSlug);
    return c.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[AdminRoute] Top3 review error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/scoring/lock-podium
 * Atomically locks the official Top 3 prize winners
 */
adminRouter.post('/scoring/lock-podium', async (c) => {
  const user = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = LockPodiumSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const lock = await db.lockPodiumWinners(user.id, editionSlug, parseResult.data);
    return c.json({
      success: true,
      message: 'Official event podium locked atomically. Results ready for publication.',
      podiumLock: lock,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Lock podium error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/event/publish-results
 * Formally marks results published in event lifecycle
 */
adminRouter.post('/event/publish-results', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const res = await db.publishOfficialResults(user.id, editionSlug);
    return c.json({
      ...res,
      success: true,
      message: 'Official event results published to public and participant leaderboards.',
    });
  } catch (err: any) {
    console.error('[AdminRoute] Publish results error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/event/release-feedback
 * Authorizes constructive feedback release to squads once event has formally concluded
 */
adminRouter.post('/event/release-feedback', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const res = await db.releaseJudgeFeedback(user.id, editionSlug);
    return c.json({
      ...res,
      success: true,
      message: 'Judge constructive feedback released to participating squads.',
    });
  } catch (err: any) {
    console.error('[AdminRoute] Release feedback error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/credentials/generate
 * Generates verifiable digital credentials for participants and winners
 */
adminRouter.post('/credentials/generate', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json().catch(() => ({}));
    const parsed = GenerateCredentialsSchema.safeParse(body);
    const overwrite = parsed.success ? parsed.data.overwrite : false;

    const result = await db.generateVerifiableCredentials(editionSlug, overwrite);
    return c.json({
      ...result,
      message: `Issued ${result.issuedCount} certificates: ${result.winnerCount || 0} winner and ${result.participantCount || 0} participation.`,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/deliberation/init
 * Initializes Grand Finale Jury Deliberation session
 */
adminRouter.post('/deliberation/init', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = InitDeliberationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const session = await db.initJuryDeliberation(
      editionSlug,
      parsed.data.topSquadIds,
      parsed.data.title,
      user.id,
      parsed.data.reason
    );

    return c.json({ success: true, session });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/deliberation/current
 * Active Grand Finale jury deliberation session
 */
adminRouter.get('/deliberation/current', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const session = await db.getCurrentJuryDeliberation(editionSlug);
    return c.json({ success: true, session });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/deliberation/certify
 * Certifies Grand Finale deliberation podium
 */
adminRouter.post('/deliberation/certify', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = CertifyDeliberationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const result = await db.certifyJuryDeliberation(
      parsed.data.deliberationId,
      parsed.data.podium,
      user.id,
      parsed.data.decisionReason,
      c.env.EDITION_SLUG || '2026'
    );

    const session = await db.getCurrentJuryDeliberation(c.env.EDITION_SLUG || '2026');
    return c.json({ ...result, success: true, session, message: 'Deliberation certified and winners locked. Publish results when ready to announce them.' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/redemptions/stats
 * Get overall meal and swag redemption breakdown
 */
adminRouter.get('/redemptions/stats', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const stats = await db.getRedemptionStats(editionSlug);
    return c.json({ success: true, stats, ...stats });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/redemptions/config
 * Get configurable redemption items
 */
adminRouter.get('/redemptions/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const items = await db.getRedemptionItems(editionSlug);
    return c.json({ success: true, items });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PUT/POST/PATCH /api/admin/redemptions/config
 * Update configurable redemption items (add/remove meals, change allowances, toggle active)
 */
const handleUpdateRedemptionsConfig = async (c: any) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = UpdateRedemptionConfigSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const updated = await db.updateRedemptionItems(editionSlug, parsed.data.items);
    return c.json({ success: true, items: updated, message: 'Redemption items configuration updated successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

adminRouter.put('/redemptions/config', handleUpdateRedemptionsConfig);
adminRouter.post('/redemptions/config', handleUpdateRedemptionsConfig);
adminRouter.patch('/redemptions/config', handleUpdateRedemptionsConfig);

// ============================================================================
// Admin College vs College Leaderboard & Verification Endpoints
// ============================================================================

/**
 * GET /api/admin/colleges
 * List all colleges (approved + pending) with search
 */
adminRouter.get('/colleges', async (c) => {
  const query = c.req.query('q') || '';
  const status = (c.req.query('status') as any) || 'all';
  try {
    const db = new DatabaseService(c.env);
    const rawColleges = await db.getColleges(query, status);
    const colleges = (rawColleges || []).map((col: any) => ({
      ...col,
      partnerStatus: col.partner_status || col.partnerStatus || 'interested',
      principalName: col.principal_name || col.principalName || '',
      principalDesignation: col.principal_designation || col.principalDesignation || 'Principal',
      coordinatorName: col.coordinator_name || col.coordinatorName || '',
      coordinatorEmail: col.coordinator_email || col.coordinatorEmail || '',
      coordinatorPhone: col.coordinator_phone || col.coordinatorPhone || '',
      studentStrength: col.student_strength ?? col.studentStrength ?? null,
      sizeCategory: col.size_category || col.sizeCategory || 'small',
      circularIssued: Boolean(col.circular_issued ?? col.circularIssued),
      kitSent: Boolean(col.kit_sent ?? col.kitSent),
      logoConsent: Boolean(col.logo_consent ?? col.logoConsent),
      logoUrl: col.logo_url || col.logoUrl || '',
    }));
    return c.json({ success: true, colleges });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/colleges
 * Create a new college record
 */
adminRouter.post('/colleges', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = CollegeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const college = await db.createCollege(parsed.data, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, college }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * PATCH /api/admin/colleges/:id
 * Update college metadata, approve pending college, or update student strength
 */
adminRouter.patch('/colleges/:id', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = UpdateCollegeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const college = await db.updateCollege(id, parsed.data, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, college });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * DELETE /api/admin/colleges/:id
 * Delete a college and unlink participants
 */
adminRouter.delete('/colleges/:id', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const db = new DatabaseService(c.env);
    await db.deleteCollege(id, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, message: 'College removed successfully' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/merge
 * Consolidate duplicate colleges: repoint registrations, merge aliases, remove source
 */
adminRouter.post('/colleges/merge', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = MergeCollegesSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const res = await db.mergeColleges(
      parsed.data.sourceCollegeId,
      parsed.data.targetCollegeId,
      parsed.data.reason,
      actorId
    );
    invalidateLeaderboardCache();
    return c.json({ ...res, message: 'Colleges merged and registrations repointed successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/import
 * Bulk import colleges from CSV
 */
adminRouter.post('/colleges/import', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    if (!body.csvText || typeof body.csvText !== 'string') {
      return c.json({ success: false, error: "Missing 'csvText' string field in request body" }, 400);
    }
    const db = new DatabaseService(c.env);
    const result = await db.importCollegesCSV(body.csvText, actorId);
    invalidateLeaderboardCache();
    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/backfill
 * Backfill existing registrations with college text to colleges table
 */
adminRouter.post('/colleges/backfill', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const res = await db.backfillParticipantColleges();
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/config
 * Read leaderboard configuration
 */
adminRouter.get('/leaderboard/config', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const config = await db.getLeaderboardConfig();
    return c.json({ success: true, config });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/leaderboard/config
 * Update point weights, threshold, or freeze status
 */
adminRouter.patch('/leaderboard/config', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const updated = await db.updateLeaderboardConfig(body, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, config: updated, message: 'Leaderboard configuration updated successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/leaderboard/snapshot
 * Trigger daily or weekly snapshot
 */
adminRouter.post('/leaderboard/snapshot', async (c) => {
  const snapshotType = c.req.query('type') as any || 'daily';
  try {
    const db = new DatabaseService(c.env);
    const res = await db.createLeaderboardSnapshot(snapshotType);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/leaderboard/registrations/:id/revoke
 * Revoke participant registration with audit reason
 */
adminRouter.post('/leaderboard/registrations/:id/revoke', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = RevokeRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Reason required (at least 3 characters)' }, 400);
    }
    const db = new DatabaseService(c.env);
    const res = await db.revokeParticipantRegistration(id, parsed.data.reason, actorId);
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/leaderboard/registrations/:id/restore
 * Restore revoked participant registration
 */
adminRouter.post('/leaderboard/registrations/:id/restore', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json().catch(() => ({}));
    const reason = body.reason || 'Restored by administrator';
    const db = new DatabaseService(c.env);
    const res = await db.restoreParticipantRegistration(id, reason, actorId);
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/leaderboard/audit
 * Fetch leaderboard audit logs
 */
adminRouter.get('/leaderboard/audit', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const logs = await db.getLeaderboardAuditLogs(100);
    return c.json({ success: true, logs });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/export
 * Export current rankings as CSV
 */
adminRouter.get('/leaderboard/export', async (c) => {
  const scope = c.req.query('scope') || 'overall';
  try {
    const db = new DatabaseService(c.env);
    const result = await db.getLeaderboardRankings({ scope, limit: 1000 });
    const rows = result.rankings || [];

    const headers = ['Rank', 'College Name', 'City', 'State', 'Size Category', 'Student Strength', 'Verified Builders', 'Idea Submissions', 'Confirmed Attendances', 'Score', 'Per Capita'];
    const csvLines = [headers.join(',')];

    for (const r of rows) {
      csvLines.push(
        [
          r.rank,
          `"${(r.college_name || '').replace(/"/g, '""')}"`,
          `"${(r.city || '').replace(/"/g, '""')}"`,
          `"${(r.state || '').replace(/"/g, '""')}"`,
          r.size_category,
          r.student_strength || '',
          r.verified_participants,
          r.idea_submissions,
          r.confirmed_attendances,
          r.score,
          r.per_capita || '',
        ].join(',')
      );
    }

    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="leaderboard-${scope}-${new Date().toISOString().split('T')[0]}.csv"`);
    return c.text(csvLines.join('\n'));
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/weekly-social
 * Generate top 10 per scope as JSON and formatted CSV for weekly social media posts
 */
adminRouter.get('/leaderboard/weekly-social', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const scopes = ['overall', 'large', 'small', 'per_capita', 'rising'];
    const summary: Record<string, any[]> = {};

    for (const sc of scopes) {
      const res = await db.getLeaderboardRankings({ scope: sc, limit: 10 });
      summary[sc] = (res.rankings || []).map((r) => ({
        rank: r.rank,
        collegeName: r.college_name,
        city: r.city,
        score: r.score,
        verifiedBuilders: r.verified_participants,
        perCapita: r.per_capita,
        delta24h: r.rank_change_24h,
        delta7d: r.rank_change_7d,
      }));
    }

    // Format plain text social summary
    let postText = `🏆 VAYUTHON 2026 // COLLEGE VS COLLEGE LEADERBOARD 🏆\nDate: ${new Date().toLocaleDateString('en-IN')}\n\n`;
    postText += `--- TOP 10 OVERALL COLLEGES ---\n`;
    (summary.overall || []).forEach((r) => {
      postText += `#${r.rank} ${r.collegeName} (${r.city || 'AP'}) — ${r.score} pts (${r.verifiedBuilders} builders)\n`;
    });

    postText += `\n--- TOP RISING COLLEGES (7-DAY GAIN) ---\n`;
    (summary.rising || []).forEach((r) => {
      postText += `#${r.rank} ${r.collegeName} — ${r.score} pts\n`;
    });

    return c.json({
      success: true,
      generatedAt: new Date().toISOString(),
      top10ByScope: summary,
      socialPostText: postText,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/internal
 * Confidential full ranking view across all colleges (ADMIN ONLY - NEVER PUBLIC)
 */
adminRouter.get('/leaderboard/internal', async (c) => {
  const scope = c.req.query('scope') || 'overall';
  const query = c.req.query('q') || '';
  try {
    const db = new DatabaseService(c.env);
    const result = await db.getLeaderboardRankings({
      scope,
      query,
      limit: 500,
      offset: 0,
      isAdmin: true, // Bypass recognition mode cap
    });
    return c.json({
      ...result,
      notice: 'CONFIDENTIAL: Internal Administrative Analytics Only — Do Not Share or Publish Publicly.',
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/pipeline
 * Partner College Onboarding Pipeline
 */
adminRouter.get('/leaderboard/pipeline', async (c) => {
  const statusFilter = c.req.query('partner_status');
  try {
    const db = new DatabaseService(c.env);
    const colleges = (await db.getColleges('', 'all')) as any[];
    let filtered = colleges;
    if (statusFilter && statusFilter !== 'all') {
      filtered = filtered.filter((c) => (c.partner_status || 'interested') === statusFilter);
    }
    return c.json({
      success: true,
      colleges: filtered.map((c) => ({
        id: c.id,
        name: c.name,
        city: c.city,
        state: c.state,
        partnerStatus: c.partner_status || 'interested',
        principalName: c.principal_name,
        principalDesignation: c.principal_designation,
        coordinatorName: c.coordinator_name,
        coordinatorEmail: c.coordinator_email,
        coordinatorPhone: c.coordinator_phone,
        logoConsent: Boolean(c.logo_consent),
        logoUrl: c.logo_url,
        milestoneTarget: c.milestone_target || 50,
        circularIssued: Boolean(c.circular_issued),
        kitSent: Boolean(c.kit_sent),

      })),
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Awards Management Routes
 */
adminRouter.get('/awards/categories', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const categories = await db.getAwardCategories();
    return c.json({ success: true, categories });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.post('/awards/categories', async (c) => {
  try {
    const body = await c.req.json();
    const parsed = AwardCategoryInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const created = await db.createAwardCategory(parsed.data);
    return c.json({ success: true, category: created }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.patch('/awards/categories/:id', async (c) => {
  const id = c.req.param('id');
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const updated = await db.updateAwardCategory(id, body);
    return c.json({ success: true, category: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.delete('/awards/categories/:id', async (c) => {
  const id = c.req.param('id');
  try {
    const db = new DatabaseService(c.env);
    await db.deleteAwardCategory(id);
    return c.json({ success: true, message: 'Category deleted' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.get('/awards', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const awards = await db.getAwards(false); // list both published & drafts
    return c.json({ success: true, awards });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.post('/awards/assign', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = AssignAwardInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const assigned = await db.assignAward({ ...parsed.data, actorId });
    return c.json({ success: true, award: assigned }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.post('/awards/publish', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = (await c.req.json().catch(() => ({}))) as any;
    const db = new DatabaseService(c.env);
    await db.publishAwards(body.categoryIds, actorId);
    return c.json({ success: true, message: 'Awards published successfully to the public portal!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.get('/awards/coverage', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const coverage: any = await db.getAwardsCoverage();
    const normalizedCoverage = {
      ...coverage,
      total_colleges: coverage.totalCount ?? coverage.total_colleges ?? 0,
      covered_colleges: coverage.coveredColleges ?? coverage.covered_colleges ?? [],
      uncovered_colleges: coverage.uncoveredColleges ?? coverage.uncovered_colleges ?? [],
    };
    return c.json({ success: true, coverage: normalizedCoverage });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

const handleCalculateAutoAwards = async (c: any) => {
  try {
    const db = new DatabaseService(c.env);
    const autoLeaders = await db.calculateAutoAwards();
    return c.json({ success: true, results: autoLeaders, autoLeaders });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
};

adminRouter.post('/awards/calculate-auto', handleCalculateAutoAwards);
adminRouter.get('/awards/calculate-auto', handleCalculateAutoAwards);
adminRouter.get('/awards/auto-leaders', handleCalculateAutoAwards);

/**
 * Credibility Content Management
 */
adminRouter.get('/credibility', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const content = await db.getCredibilityContent();
    return c.json({ success: true, credibility: content });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.put('/credibility/:key', async (c) => {
  const key = c.req.param('key');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const res = await db.updateCredibilityContent(key, body, actorId);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Weekly Coordinator Digest Generator
 * Formats individual emails/summaries containing ONLY their own numbers, zero peer ranks.
 */
adminRouter.get('/leaderboard/coordinator-summaries', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const colleges = (await db.getColleges('', 'approved')) as any[];
    const summaries: any[] = [];

    for (const col of colleges) {
      if (col.coordinator_email) {
        try {
          const dash = await db.getCollegePrivateDashboard(col.coordinator_email);
          summaries.push({
            collegeId: col.id,
            collegeName: col.name,
            coordinatorName: col.coordinator_name || 'Institution SPOC',
            coordinatorEmail: col.coordinator_email || null,
            verifiedParticipants: dash.metrics.verifiedParticipants,
            registeredTeams: dash.metrics.registeredTeams,
            milestoneTarget: dash.metrics.milestoneTarget,
            milestoneProgressPercent: dash.metrics.milestoneProgressPercent,
            leadingAwardsCount: dash.leadingAwards.length,
            dashboardUrl: '/college-portal',
          });
        } catch (e) {}
      }
    }

    return c.json({
      success: true,
      count: summaries.length,
      summaries,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ============================================================================
// Referrals & Ambassador Management Endpoints
// ============================================================================

adminRouter.get('/referrals/overview', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const overview = await db.getReferralsOverview(editionSlug);
    return c.json({ success: true, ...overview });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.get('/referrals/ambassadors', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const ambassadors = await db.getAllAmbassadors(editionSlug);
    return c.json({ success: true, ambassadors });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.get('/referrals/milestones', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, events: await db.getAmbassadorMilestoneEvents(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminRouter.get('/referrals/exclusions', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, exclusions: await db.getReferralExclusionRecords(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminRouter.patch('/referrals/milestones/:eventId/reward', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  if (typeof body.rewardGiven !== 'boolean') return c.json({ success: false, error: 'rewardGiven must be true or false' }, 400);
  const db = new DatabaseService(c.env);
  const actor = c.get('user')?.id || 'admin';
  try { return c.json({ success: true, event: await db.setAmbassadorMilestoneReward(c.req.param('eventId'), body.rewardGiven, actor) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 400); }
});

adminRouter.post('/referrals/milestones/:eventId/resend', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const eventId = c.req.param('eventId');
  const db = new DatabaseService(c.env);
  const reminder = new ReminderService(c.env);
  try {
    const event: any = (await db.getAmbassadorMilestoneEvents(editionSlug)).find((item: any) => item.id === eventId);
    if (!event?.ambassador) return c.json({ success: false, error: 'Milestone event not found' }, 404);
    const ambassador = event.ambassador;
    const count = (await db.getQualifiedReferrals(ambassador.referral_code || '', null, editionSlug)).length;
    const board = await db.getAmbassadorLeaderboard(editionSlug);
    const rows = ambassador.type === 'influencer' ? board.influencers : board.studentAmbassadors;
    const rank = rows.find((row: any) => row.id === ambassador.id)?.rank ?? null;
    const nextMilestone = normalizeReferralMilestones((await db.getEventConfig(editionSlug)).referrals_milestone_thresholds).find((item) => item.threshold > count)?.threshold ?? null;
    const rewardLabel = normalizeReferralMilestones((await db.getEventConfig(editionSlug)).referrals_milestone_thresholds).find((item) => item.threshold === Number(event.threshold))?.reward_label || '';
    const result = await reminder.sendAmbassadorMilestoneEmail({ email: ambassador.email, name: ambassador.name, threshold: event.threshold, paidCount: count, rank, nextMilestone, rewardLabel });
    await db.updateAmbassadorMilestoneEmailStatus(eventId, result.success ? 'sent' : 'failed', result.error || null);
    return c.json({ success: result.success, error: result.error || null }, result.success ? 200 : 502);
  } catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminRouter.get('/referrals/milestones/export', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const thresholdFilter = Number(c.req.query('threshold')) || null;
  const db = new DatabaseService(c.env);
  try {
    const events = await db.getAmbassadorMilestoneEvents(editionSlug);
    const filtered = thresholdFilter ? events.filter((event: any) => Number(event.threshold) === thresholdFilter) : events;
    const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [['Ambassador name','Type','College','Email','Phone','Code','Current paid count','Threshold','Reached at','Still qualifies','Reward label','Reward given','Reward given at','Reward given by']];
    for (const event of filtered as any[]) {
      const ambassador = event.ambassador || event.ambassadors || {};
      const paidCount = ambassador.referral_code ? (await db.getQualifiedReferrals(ambassador.referral_code, null, editionSlug)).length : 0;
      const config = await db.getEventConfig(editionSlug).catch(() => null);
      const rewardLabel = normalizeReferralMilestones(config?.referrals_milestone_thresholds).find((item) => item.threshold === Number(event.threshold))?.reward_label || '';
      rows.push([ambassador.name, ambassador.type, ambassador.college, ambassador.email, ambassador.phone, ambassador.referral_code, paidCount, event.threshold, event.reached_at, event.stillQualifies ? 'yes' : 'no', rewardLabel, event.reward_given ? 'yes' : 'no', event.reward_given_at, event.reward_given_by].map(csv));
    }
    return c.text(rows.map((row) => row.join(',')).join('\n'), 200, { 'Content-Type': 'text/csv; charset=UTF-8', 'Content-Disposition': `attachment; filename="vayuthon_referral_milestones_${editionSlug}.csv"` });
  } catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminRouter.post('/referrals/freeze', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  const db = new DatabaseService(c.env);
  try {
    const existing = await db.listReferralLeaderboardSnapshots(editionSlug);
    if (existing.length && body.confirm !== true) return c.json({ success: false, requiresConfirmation: true, error: 'This creates a new immutable final standings snapshot. Confirm to continue.' }, 409);
    const snapshots = await db.freezeAmbassadorStandings(editionSlug, c.get('user')?.id || 'admin');
    return c.json({ success: true, snapshots });
  } catch (err: any) { return c.json({ success: false, error: err.message }, 400); }
});

adminRouter.get('/referrals/snapshots', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, snapshots: await db.listReferralLeaderboardSnapshots(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminRouter.patch('/referrals/teams/:teamId/exclusion', async (c) => {
  const teamId = c.req.param('teamId');
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  if (body.excluded === true && !String(body.reason || '').trim()) return c.json({ success: false, error: 'A reason is required to exclude a referral.' }, 400);
  const db = new DatabaseService(c.env);
  const actor = c.get('user')?.id || 'admin';
  try { return c.json({ success: true, exclusion: await db.setReferralExclusion(teamId, String(body.reason || ''), actor, body.excluded !== false) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 400); }
});

adminRouter.patch('/referrals/ambassadors/:id', async (c) => {
  const id = c.req.param('id');
  let body: any = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const { action, customCode, notes, shareNotesWithApplicant } = body;
  if (!['approved', 'rejected', 'suspended', 'disqualified'].includes(action)) {
    return c.json({ success: false, error: 'Unsupported ambassador action' }, 400);
  }
  if ((action === 'suspended' || action === 'disqualified') && !String(notes || '').trim()) {
    return c.json({ success: false, error: 'A reason is required to suspend or disqualify an ambassador.' }, 400);
  }

  const db = new DatabaseService(c.env);
  const reminder = new ReminderService(c.env);
  try {
    let setupLink: string | undefined;
    let existingAuthUser: boolean | undefined;
    if (action === 'approved') {
      const siteUrl = (c.env.PUBLIC_SITE_URL || 'https://vayuthon.genmitra.com').replace(/\/+$/, '');
      const provisioned = await db.provisionAmbassadorAuthAndGenerateSetupLink(id, `${siteUrl}/ambassadors/set-password`);
      setupLink = provisioned.setupLink;
      existingAuthUser = provisioned.existingUser;
    }
    const updated = await db.updateAmbassadorStatus(id, action, { customCode, notes });

    // Dispatch status email (approval or rejection)
    let emailResult: { success: boolean; error?: string } = { success: false };
    try {
      if (action === 'approved') {
        const config = await db.getEventConfig(updated.edition_slug || '2026').catch(() => null);
        emailResult = await reminder.sendAmbassadorApprovalEmail({
          email: updated.email,
          name: updated.name,
          type: updated.type,
          referralCode: updated.referral_code,
          milestoneThresholds: config?.referrals_milestone_thresholds,
          setupLink,
          existingAccount: existingAuthUser,
        });
      } else if (action === 'rejected') {
        emailResult = await reminder.sendAmbassadorRejectionEmail({
          email: updated.email,
          name: updated.name,
          type: updated.type,
          notes: updated.notes,
          shareNotes: !!shareNotesWithApplicant,
        });
      }
    } catch (sendErr: any) {
      emailResult = { success: false, error: sendErr.message || 'Email delivery exception' };
    }

    const finalAmbassador = action === 'approved' || action === 'rejected'
      ? await db.updateAmbassadorEmailStatus(id, emailResult.success ? 'sent' : 'failed', emailResult.success ? null : emailResult.error).catch(() => updated)
      : updated;

    const { dashboard_token_hash: _legacyTokenHash, auth_user_id: _authUserId, auth_access_banned_by_ambassador: _authAccessBanFlag, ...safeAmbassador } = (finalAmbassador || updated) as any;
    return c.json({
      success: true,
      message: `Ambassador application ${action} successfully.${action === 'approved' && !emailResult.success ? ' Note: Email delivery failed, you can retry from the panel.' : ''}`,
      ambassador: safeAmbassador,
      ...(existingAuthUser !== undefined ? { existingAuthUserLinked: existingAuthUser } : {}),
      emailSent: emailResult.success,
      emailError: emailResult.error || null,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

adminRouter.post('/referrals/ambassadors/:id/resend-email', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const reminder = new ReminderService(c.env);

  try {
    const amb = await db.getAmbassadorById(id);
    if (!amb) {
      return c.json({ success: false, error: 'Ambassador not found' }, 404);
    }
    if (amb.status !== 'approved' && amb.status !== 'rejected') {
      return c.json({ success: false, error: 'Email can only be resent for approved or rejected applications' }, 400);
    }

    let emailResult: { success: boolean; error?: string } = { success: false };
    if (amb.status === 'approved') {
      const config = await db.getEventConfig(amb.edition_slug || '2026').catch(() => null);
      const siteUrl = (c.env.PUBLIC_SITE_URL || 'https://vayuthon.genmitra.com').replace(/\/+$/, '');
      const provisioned = await db.provisionAmbassadorAuthAndGenerateSetupLink(id, `${siteUrl}/ambassadors/set-password`);
      emailResult = await reminder.sendAmbassadorApprovalEmail({
        email: amb.email,
        name: amb.name,
        type: amb.type,
        referralCode: amb.referral_code,
        milestoneThresholds: config?.referrals_milestone_thresholds,
        setupLink: provisioned.setupLink,
        existingAccount: provisioned.existingUser,
      });
    } else if (amb.status === 'rejected') {
      emailResult = await reminder.sendAmbassadorRejectionEmail({
        email: amb.email,
        name: amb.name,
        type: amb.type,
        notes: amb.notes,
        shareNotes: true,
      });
    }

    const updated = await db.updateAmbassadorEmailStatus(
      id,
      emailResult.success ? 'sent' : 'failed',
      emailResult.success ? null : emailResult.error
    );

    return c.json({
      success: emailResult.success,
      message: emailResult.success ? 'Status email dispatched successfully.' : `Email delivery failed: ${emailResult.error}`,
      emailStatus: emailResult.success ? 'sent' : 'failed',
      emailError: emailResult.error || null,
      ambassador: (() => { const { dashboard_token_hash: _legacyTokenHash, auth_user_id: _authUserId, auth_access_banned_by_ambassador: _authAccessBanFlag, ...safe } = updated as any; return safe; })(),
    }, emailResult.success ? 200 : 502);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.post('/referrals/ambassadors/:id/reset-password', async (c) => {
  const id = c.req.param('id');
  const siteUrl = (c.env.PUBLIC_SITE_URL || 'https://vayuthon.genmitra.com').replace(/\/+$/, '');
  const db = new DatabaseService(c.env);
  try {
    const result = await db.generateAmbassadorPasswordResetLink(id, `${siteUrl}/ambassadors/set-password`, c.get('user').id);
    return c.json({ success: true, resetLink: result.resetLink, generatedAt: result.audit.created_at, generatedBy: result.audit.actor_id });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Could not generate a password reset link.' }, 400);
  }
});

adminRouter.get('/referrals/export', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const ambassadors = await db.getAllAmbassadors(editionSlug);
    const escapeCsv = (val: unknown) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      'Ambassador ID',
      'Name',
      'Email',
      'Phone',
      'College',
      'Year',
      'Type',
      'Status',
      'Email Status',
      'Referral Code',
      'Referral Link',
      'Paid Referrals Count',
      'Referred Squad Names',
      'Suspicious Flags',
      'Created At',
      'Reviewed At',
      'Notes',
    ];

    const lines = [headers.join(',')];
    for (const amb of ambassadors) {
      const squadNames = (amb.referredSquads || []).map((s: any) => s.teamName).join('; ');
      const flags = (amb.suspiciousFlags || []).join('; ');
      lines.push([
        escapeCsv(amb.id),
        escapeCsv(amb.name),
        escapeCsv(amb.email),
        escapeCsv(amb.phone),
        escapeCsv(amb.college),
        escapeCsv(amb.year),
        escapeCsv(amb.type),
        escapeCsv(amb.status),
        escapeCsv(amb.email_status || 'pending'),
        escapeCsv(amb.referral_code),
        escapeCsv(amb.referralLink),
        escapeCsv(amb.paidCount),
        escapeCsv(squadNames),
        escapeCsv(flags),
        escapeCsv(amb.created_at),
        escapeCsv(amb.reviewed_at),
        escapeCsv(amb.notes),
      ].join(','));
    }

    return c.text(lines.join('\n'), 200, {
      'Content-Type': 'text/csv; charset=UTF-8',
      'Content-Disposition': `attachment; filename="vayuthon_ambassadors_${editionSlug}_${new Date().toISOString().split('T')[0]}.csv"`,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRouter.patch('/referrals/config', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  let body: any = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateReferralConfig(editionSlug, {
      referrals_enabled: body.referrals_enabled,
      referrals_contest_end_at: body.referrals_contest_end_at,
      referrals_milestone_thresholds: body.referrals_milestone_thresholds,
      referrals_top_squad_threshold: body.referrals_top_squad_threshold,
      public_top_referring_squads_enabled: body.public_top_referring_squads_enabled,
      ambassador_application_ack_enabled: body.ambassador_application_ack_enabled,
      ambassador_milestone_emails_enabled: body.ambassador_milestone_emails_enabled,
      ambassador_self_service_password_reset_enabled: body.ambassador_self_service_password_reset_enabled,
    });
    return c.json({ success: true, config: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});





