import { youtubeVideoId } from '../../../shared/youtube-stream.ts';
import { MAX_SPOT_REGISTRATION_SURCHARGE, SPOT_SURCHARGE_AMOUNT_KEYS } from '../../../shared/registration-plans.ts';
import { workflowEmailSettingKeys } from '../../../shared/workflow-email-settings.ts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { certificateTemplateError } from '../services/certificate-template-validation.ts';
import { adminCertificateDesignsRouter } from './admin-certificate-designs.ts';
import { emailProviders } from '../../../shared/email-providers.ts';
import { defaultEmailProvider, emailProviderConfigured } from '../services/email-providers.ts';
import { registrationLimitError } from '../../../shared/registration-capacity.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { DatabaseService } from '../services/supabase.ts';
import { parseToTimestamptz } from '../utils/timezone.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminEventSettingsRouter = new Hono<{ Bindings: Record<string, string> }>();

adminEventSettingsRouter.route('/certificate-designs', adminCertificateDesignsRouter);

adminEventSettingsRouter.get('/certificate-template', async (c) => {
  const cfg = await new DatabaseService(c.env).getEventConfig(c.env.EDITION_SLUG || '2026');
  c.header('Cache-Control', 'private, no-store');
  return c.json({ success: true, certificate_template: cfg.certificate_template ?? null });
});

adminEventSettingsRouter.put('/certificate-template', bodyLimit({
  maxSize: 5_120_000,
  onError: c => c.json({ success: false, error: 'The certificate designs are too large. Reduce the background or logo file sizes and try again.' }, 413),
}), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !('certificate_template' in body)) {
    return c.json({ success: false, error: 'Send only the certificate design in this request.' }, 400);
  }
  const certificateTemplate = body.certificate_template;
  const error = certificateTemplateError(certificateTemplate);
  if (error) return c.json({ success: false, error }, 400);
  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateConfig(c.env.EDITION_SLUG || '2026', { certificate_template: certificateTemplate });
    if (updated?.certificate_template == null) throw new Error('Certificate template missing from update result');
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Could not save the certificate design. Your draft is still open; please try again.' }, 500);
  }
});


adminEventSettingsRouter.get('/config/email-provider', async (c) => {
  const config = await new DatabaseService(c.env).getEventConfig(c.env.EDITION_SLUG || '2026');
  return c.json({
    provider: config.app_email_provider ?? null,
    defaultProvider: defaultEmailProvider(c.env) ?? null,
    available: emailProviders.filter(({ value }) => emailProviderConfigured(value, c.env)).map(({ value }) => value),
  });
});

adminEventSettingsRouter.patch('/config/email-provider', async (c) => {
  const body = await c.req.json().catch(() => null);
  const provider: unknown = body?.provider;
  const option = emailProviders.find(({ value }) => value === provider);
  if (provider !== null && !option) {
    return c.json({ error: 'Choose a supported email provider.' }, 400);
  }
  if (option && !emailProviderConfigured(option.value, c.env)) {
    return c.json({ error: 'Set up this provider’s Worker credentials before switching.' }, 400);
  }
  const edition = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(edition);
  if (!('app_email_provider' in config)) {
    return c.json({ error: 'Apply the application email provider migration before switching.' }, 503);
  }
  const updated = await db.updateConfig(edition, { app_email_provider: provider });
  if (updated?.app_email_provider !== provider) {
    return c.json({ error: 'Could not save the email provider.' }, 503);
  }
  return c.json({ provider: updated.app_email_provider });
});

/**
 * GET /api/admin/config
 * Read complete operational config for admin editor
 */
adminEventSettingsRouter.get('/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  return c.json({ success: true, config: cfg });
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
    'registration_plans',
    'show_partnership_categories_with_sponsors',
    'public_checkout_enabled',
    'enabled_payment_gateways',
    'spot_registration_enabled',
    'spot_registration_surcharge_mode',
    ...SPOT_SURCHARGE_AMOUNT_KEYS,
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
    'team_edits_enabled',
    'team_edits_close_at',
    'allow_paid_team_withdrawal',
    'accommodation_requests_enabled',
    'accommodation_requests_close_at',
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
    ...workflowEmailSettingKeys,
  ];

  const timestampFields = new Set([
    'accommodation_requests_close_at',
    'team_edits_close_at',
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
        const error = certificateTemplateError(val);
        if (error) return c.json({ success: false, error }, 400);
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

  if (workflowEmailSettingKeys.some(key => key in filteredUpdates && typeof filteredUpdates[key] !== 'boolean')) {
    return c.json({ success: false, error: 'Email notification settings must be boolean.' }, 400);
  }
  if ('accommodation_requests_enabled' in filteredUpdates && typeof filteredUpdates.accommodation_requests_enabled !== 'boolean') {
    return c.json({ success: false, error: 'Allow accommodation requests must be a boolean.' }, 400);
  }
  if ('team_edits_enabled' in filteredUpdates && typeof filteredUpdates.team_edits_enabled !== 'boolean') {
    return c.json({ success: false, error: 'Allow team edits must be a boolean.' }, 400);
  }
  if ('allow_paid_team_withdrawal' in filteredUpdates && typeof filteredUpdates.allow_paid_team_withdrawal !== 'boolean') {
    return c.json({ success: false, error: 'Allow paid-squad withdrawal must be a boolean.' }, 400);
  }
  if ('registration_plans' in filteredUpdates) {
    const plans = filteredUpdates.registration_plans;
    if (!Array.isArray(plans) || plans.length !== 2 || plans.some((plan: any) =>
      !plan || !['team_pass', 'team_pass_meals'].includes(plan.id) || typeof plan.active !== 'boolean')) {
      return c.json({ success: false, error: 'Registration plan availability settings are invalid.' }, 400);
    }
  }

  if ('squad_registration_limit' in filteredUpdates) {
    const error = registrationLimitError(filteredUpdates.squad_registration_limit);
    if (error) return c.json({ success: false, error }, 400);
  }

  // Verify event-time invariants across current config and incoming updates
  const currentConfig = await db.getEventConfig(editionSlug);
  const spotSurchargeSettings = ['spot_registration_surcharge_mode', ...SPOT_SURCHARGE_AMOUNT_KEYS];
  if (spotSurchargeSettings.some(key => key in filteredUpdates && !(key in currentConfig))) {
    return c.json({ success: false, error: 'Apply the spot pricing migration before updating the surcharge.' }, 503);
  }
  const surchargeMode = filteredUpdates.spot_registration_surcharge_mode;
  if ('spot_registration_surcharge_mode' in filteredUpdates && surchargeMode !== 'shared' && surchargeMode !== 'per_plan') {
    return c.json({ success: false, error: 'Choose shared or per-plan spot surcharges.' }, 400);
  }
  for (const key of SPOT_SURCHARGE_AMOUNT_KEYS) {
    if (!(key in filteredUpdates)) continue;
    const surcharge = filteredUpdates[key];
    if (typeof surcharge !== 'number' || !Number.isInteger(surcharge) || surcharge < 0 || surcharge > MAX_SPOT_REGISTRATION_SURCHARGE) {
      return c.json({ success: false, error: 'Enter a valid non-negative surcharge in whole rupees.' }, 400);
    }
  }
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
  if (workflowEmailSettingKeys.some(key => key in filteredUpdates && !(key in currentConfig))) {
    return c.json({ success: false, error: 'Apply the workflow email settings migration before updating these settings.' }, 503);
  }
  if (['accommodation_requests_enabled', 'accommodation_requests_close_at'].some(key => key in filteredUpdates && !(key in currentConfig))) {
    return c.json({ success: false, error: 'Apply the accommodation request settings migration before updating these settings.' }, 503);
  }
  if (('team_edits_enabled' in filteredUpdates && !('team_edits_enabled' in currentConfig))
    || ('team_edits_close_at' in filteredUpdates && !('team_edits_close_at' in currentConfig))) {
    return c.json({ success: false, error: 'Apply the team-edit settings migration before updating this setting.' }, 503);
  }
  if ('allow_paid_team_withdrawal' in filteredUpdates && !('allow_paid_team_withdrawal' in currentConfig)) {
    return c.json({ success: false, error: 'Apply the squad-withdrawal migration before updating this setting.' }, 503);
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
    const url = typeof filteredUpdates.live_stream_url === 'string' ? filteredUpdates.live_stream_url.trim() : '';
    if (url && !youtubeVideoId(url)) {
      return c.json({ success: false, error: 'Enter a valid HTTPS YouTube URL or YouTube video ID.' }, 400);
    }
    filteredUpdates.live_stream_url = url;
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

adminEventSettingsRouter.patch('/config', handleUpdateEventConfig);
adminEventSettingsRouter.put('/config', handleUpdateEventConfig);
adminEventSettingsRouter.post('/config', handleUpdateEventConfig);
