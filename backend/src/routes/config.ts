import { readPublicInspiration, readPublicProjection } from '../services/public-inspiration-cache.ts';
import { getSpotRegistrationPlans } from '../../../shared/registration-plans.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import {
  formatCalendarDate,
  formatStartEndTimeDisplay,
  formatDateTimeIST,
} from '../utils/timezone.ts';

export const configRouter = new Hono<{ Bindings: Record<string, string> }>();

configRouter.get('/stream', async (c) => {
  c.header('Cache-Control', 'no-store');
  const edition = c.env.EDITION_SLUG || '2026';
  let defer: ((work: Promise<unknown>) => void) | undefined;
  try {
    const ctx = c.executionCtx;
    defer = work => ctx.waitUntil(work);
  } catch { /* Non-Workers runtimes may not have an execution context. */ }
  try {
    const config = await readPublicProjection(c.req.url, edition, 'stream', 15, async () => {
      const broadcast = await new DatabaseService(c.env).getPublicBroadcast(edition);
      return {
        live_stream_url: broadcast.live_stream_url || '',
        live_stream_title: broadcast.live_stream_title || '',
        live_stream_status: broadcast.live_stream_status || 'standby',
        live_stream_description: broadcast.live_stream_description || '',
        venue_name: broadcast.venue_name || '',
      };
    }, defer);
    return c.json({ success: true, config });
  } catch {
    return c.json({ success: false, error: 'Could not check broadcast status.' }, 503);
  }
});

configRouter.get('/', async (c) => {
  c.header('Cache-Control', 'no-store');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  let defer: ((work: Promise<unknown>) => void) | undefined;
  try {
    const ctx = c.executionCtx;
    defer = work => ctx.waitUntil(work);
  } catch {
    // Unit tests and other non-Workers runtimes do not provide an execution context.
  }
  const [config, inspiration] = await Promise.all([
    db.getEventConfig(editionSlug),
    readPublicInspiration(c.req.url, editionSlug, async () =>
      (await db.getInspirationAreas(editionSlug)).map((item: any) => ({
        sparkNumber: item.spark_number,
        name: item.name,
        description: item.description,
      })), defer),
  ]);

  const [registrationCapacity, completingPaymentCount, waitlistCount] = await Promise.all([
    db.getRegistrationCapacity(editionSlug, config),
    config.completing_payment_signal_enabled ? db.getCompletingPaymentCount(editionSlug, 15) : null,
    db.getWaitlistCount(editionSlug),
  ]);

  return c.json({
    success: true,
    edition: editionSlug,
    config: {
      title: config.title,
      tagline: config.tagline,
      status: config.status,
      currentPhase: config.current_phase,
      timezone: config.timezone || 'Asia/Kolkata',
      eventDate: config.event_date || '2026-12-19',
      eventDateDisplay: formatCalendarDate(config.event_date || '2026-12-19'),
      durationHours: Number(config.duration_hours || 24),
      timeStatus: config.time_status || 'tba',
      startAt: config.start_at || null,
      endAt: config.end_at || null,
      startEndTimeDisplay: formatStartEndTimeDisplay(config.start_at, config.end_at, config.time_status),
      registrationOpenAt: config.registration_open_at || null,
      registrationOpenAtDisplay: formatDateTimeIST(config.registration_open_at),
      registrationCloseAt: config.registration_close_at || null,
      registrationCloseAtDisplay: formatDateTimeIST(config.registration_close_at),
      submissionStartAt: config.submission_open_at || null,
      submissionStartAtDisplay: formatDateTimeIST(config.submission_open_at),
      submissionDeadline: config.submission_deadline || null,
      submissionDeadlineDisplay: formatDateTimeIST(config.submission_deadline),
      documentationSubmissionStartAt: config.documentation_submission_open_at || null,
      documentationSubmissionDeadline: config.documentation_submission_deadline || null,
      registrationCapacity,
      teamEditsEnabled: config.team_edits_enabled !== false,
      teamEditsCloseAt: config.team_edits_close_at ?? null,
      allowPaidTeamWithdrawal: config.allow_paid_team_withdrawal === true,
      accommodationRequestsEnabled: config.accommodation_requests_enabled !== false,
      accommodationRequestsCloseAt: config.accommodation_requests_close_at ?? null,
      completingPaymentSignalEnabled: Boolean(config.completing_payment_signal_enabled),
      completingPaymentCount,
      waitlistCount,
      abandonedRemindersEnabled: config.abandoned_reminders_enabled !== false,
      abandonedRemindersConfig: config.abandoned_reminders_config || null,
      minTeamSize: config.min_team_size,
      maxTeamSize: config.max_team_size,
      allowSolo: config.allow_solo,
      eligibilitySummary: config.eligibility_summary,
      registrationFee: Number(config.registration_fee),
      registrationPlans: config.registration_plans,
      showPartnershipCategoriesWithSponsors: Boolean(config.show_partnership_categories_with_sponsors),
      publicCheckoutEnabled: Boolean(config.public_checkout_enabled),
      spotRegistrationEnabled: Boolean(config.spot_registration_enabled),
      spotRegistrationPlans: getSpotRegistrationPlans(config),
      spotRegistrationPaymentMode: config.spot_registration_payment_mode || 'both',
      projectFeedbackEnabled: Boolean(config.project_feedback_enabled),
      visitorRegistrationEnabled: config.visitor_registration_enabled !== false,
      visitorPaymentRequired: Boolean(config.visitor_payment_required),
      visitorFee: Number(config.visitor_fee || 0),
      visitorPaymentMode: config.visitor_payment_mode || 'both',
      feeUnit: config.fee_unit,
      currency: config.currency,
      eventFormat: config.event_format,
      venue: {
        name: config.venue_name,
        address: config.venue_address,
        zone: config.venue_zone || 'Innovation Hall & Ground Floor Labs',
      },
      totalPrizePool: config.total_prize_pool,
      prizeStatus: config.prize_status,
      contact: {
        email: config.contact_email,
        phone: config.contact_phone,
        websiteUrl: config.website_url,
      },
      liveStreamUrl: config.live_stream_url || '',
      liveStreamTitle: config.live_stream_title || '',
      liveStreamStatus: config.live_stream_status || 'standby',
      liveStreamDescription: config.live_stream_description || '',
      certificateTemplate: config.certificate_template || null,
      enabledPaymentGateways: Array.isArray(config.enabled_payment_gateways)
        ? config.enabled_payment_gateways.filter((gateway: unknown) => gateway === 'razorpay' || gateway === 'cashfree')
        : [],
    },
    inspirationAreas: inspiration,
  });
});
