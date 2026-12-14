import { youtubeVideoId } from '../../../shared/youtube-stream.ts';
import { MAX_SPOT_REGISTRATION_SURCHARGE, SPOT_SURCHARGE_AMOUNT_KEYS } from '../../../shared/registration-plans.ts';
import { workflowEmailSettingKeys } from '../../../shared/workflow-email-settings.ts';
import { Hono } from 'hono';
import { emailProviders } from '../../../shared/email-providers.ts';
import { defaultEmailProvider, emailProviderConfigured } from '../services/email-providers.ts';
import { registrationLimitError } from '../../../shared/registration-capacity.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { DatabaseService } from '../services/supabase.ts';
import { parseToTimestamptz } from '../utils/timezone.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminEventSettingsRouter = new Hono<{ Bindings: Record<string, string> }>();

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
        if (!val || typeof val !== 'object' || Array.isArray(val) || JSON.stringify(val).length > 5_000_000) {
          return c.json({ success: false, error: 'Certificate template must be a valid design under 5 MB.' }, 400);
        }
        const storedTemplate = val as Record<string, any>;
        const templates = storedTemplate.participant && storedTemplate.winner
          ? [storedTemplate.participant, storedTemplate.winner, ...('special_award' in storedTemplate ? [storedTemplate.special_award] : [])]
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
