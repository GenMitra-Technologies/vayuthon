import { registrationCutoffReached } from '../utils/registration-cutoff.ts';
import { squadFollowUpStage } from './registration-follow-up-stage.ts';
import { defaultEmailProvider, zohoSendMailToken } from './email-providers.ts';
import { accommodationCheckInDate, accommodationPolicy, accommodationReceipt } from '../../../shared/accommodation.ts';
import { emailLink, escapeEmailHtml, renderEventEmail } from './event-email-template.ts';
import { REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';
import { DatabaseService, mockStorage, type SupabaseEnv } from './supabase.ts';
import { generateHmacSha256Hex } from '../utils/crypto.ts';
import { sendZohoMail } from './zoho-smtp.ts';
import {
  buildReferralLink,
  buildWhatsAppShareUrl,
  EVENT_NAME,
  EVENT_DATES,
  DEFAULT_SITE_URL,
  normalizeReferralMilestones,
} from '../../../shared/referrals.ts';

export interface EmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
  templateType: string;
  teamId?: string;
  metadata?: Record<string, unknown>;
}

export class ReminderService {
  private env: SupabaseEnv & Record<string, any>;
  private db: DatabaseService;

  constructor(env: SupabaseEnv & Record<string, any>) {
    this.env = env;
    this.db = new DatabaseService(env);
  }

  async sendPendingSquadFollowUpEmail(params: { accountId: string; email: string; name: string }) {
    const siteUrl = (this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    const editionSlug = this.env.EDITION_SLUG || '2026';
    const config = await this.db.getEventConfig(editionSlug);
    const capacity = await this.db.getRegistrationCapacity(editionSlug, config);
    const remaining = capacity.remaining;
    const capacityMessage = capacity.limit === null
      ? 'Please complete your registration soon to secure your place. Availability can change as teams register.'
      : remaining !== null && remaining > 0
        ? `${EVENT_NAME} is capped at ${capacity.limit} confirmed squads. Places are limited and can fill quickly, so please complete your registration soon. Once the cap is reached, new participants may need to join the waitlist.`
        : `The ${capacity.limit}-squad confirmation cap has been reached. Please check the registration page for current availability and waitlist options.`;
    const subject = `Complete your ${EVENT_NAME} squad registration soon`;
    const text = `Hi ${params.name || 'Builder'},\n\n` +
      `Your ${EVENT_NAME} account is ready, but we could not find it linked to an active squad. If you plan to participate, create a squad or join one with a team code.\n\n` +
      `${capacityMessage}\n\n` +
      `Continue registration: ${siteUrl}/how-to-register\n\n` +
      `If you have already joined a squad, you can ignore this email.\n\n` +
      `Best regards,\nThe ${EVENT_NAME} Team`;
    const html = renderEventEmail({
      subject,
      label: 'Registration follow-up',
      heading: 'Find or create your VAYUTHON squad',
      body: `<p>Hi <strong>${escapeEmailHtml(params.name || 'Builder')}</strong>,</p>
        <p>Your ${escapeEmailHtml(EVENT_NAME)} account is ready, but we could not find it linked to an active squad.</p>
        <p><strong>${escapeEmailHtml(capacityMessage)}</strong></p>
        <p>If you plan to participate, you can create a squad or join one using a team code. If you have already joined a squad, you can ignore this email.</p>`,
      action: { url: `${siteUrl}/how-to-register`, label: 'Continue registration' },
    });

    return this.sendEmail({
      to: params.email,
      subject,
      text,
      html,
      templateType: 'pending_squad_follow_up',
      metadata: { accountId: params.accountId },
    });
  }

  async dispatchAmbassadorMilestones(teamId: string) {
    try {
      const reached = await this.db.processAmbassadorMilestonesForTeam(teamId);
      for (const item of reached) {
        try {
          const config = await this.db.getEventConfig(item.editionSlug).catch(() => null);
          if (config?.ambassador_milestone_emails_enabled === false) {
            await this.db.updateAmbassadorMilestoneEmailStatus(item.event.id, 'skipped', 'Milestone emails are disabled by an administrator.');
            continue;
          }
          const board = await this.db.getAmbassadorLeaderboard(item.editionSlug);
          const categoryRows = item.ambassador.type === 'influencer' ? board.influencers : board.studentAmbassadors;
          const rank = categoryRows.find((row: any) => row.id === item.ambassador.id)?.rank ?? null;
          const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);
          const nextMilestone = milestones.find((milestone) => milestone.threshold > item.paidCount)?.threshold ?? null;
          const result = await this.sendAmbassadorMilestoneEmail({
            email: item.ambassador.email,
            name: item.ambassador.name,
            threshold: item.event.threshold,
            paidCount: item.paidCount,
            rank,
            nextMilestone,
            rewardLabel: item.event.reward_label,
          });
          await this.db.updateAmbassadorMilestoneEmailStatus(item.event.id, result.success ? 'sent' : 'failed', result.error || null);
          if (!result.success) console.warn('[Referrals] Milestone email failed:', result.error);
        } catch (err: any) {
          await this.db.updateAmbassadorMilestoneEmailStatus(item.event.id, 'failed', err.message || 'Email dispatch failed').catch(() => {});
          console.warn('[Referrals] Milestone email dispatch failed non-critically:', err);
        }
      }
    } catch (err) {
      console.warn('[Referrals] Milestone processing failed non-critically:', err);
    }
  }

  getSalt(): string {
    return this.env.CONSENT_HASH_SALT || this.env.ADMIN_API_TOKEN || 'vayuthon-reminder-salt-default';
  }

  async generateToken(teamId: string): Promise<string> {
    return generateHmacSha256Hex(this.getSalt(), `reminder:${teamId}`);
  }

  async verifyToken(teamId: string, token: string): Promise<boolean> {
    if (!teamId || !token) return false;
    const expected = await this.generateToken(teamId);
    return token.toLowerCase() === expected.toLowerCase();
  }

  async sendEmail(payload: EmailPayload): Promise<{ success: boolean; id?: string; error?: string }> {
    const editionSlug = this.env.EDITION_SLUG || '2026';
    let result: { success: boolean; id?: string; error?: string } = { success: false, error: 'No provider configured' };

    const isProduction = (this.env.ENVIRONMENT || '').toLowerCase() === 'production';

    let config;
    try {
      config = await this.db.getEventConfig(editionSlug);
    } catch {
      return { success: false, error: 'Unable to read the application email settings.' };
    }
    const configuredProvider = config.app_email_provider || this.env.EMAIL_PROVIDER?.trim().toLowerCase();
    const provider = config.app_email_provider || defaultEmailProvider(this.env);

    if (provider === 'zoho-cpaas') {
      const token = zohoSendMailToken(this.env);
      if (!token) {
        result = { success: false, error: 'Missing ZOHO_SEND_MAIL_TOKEN' };
        console.warn('[ReminderService] Missing ZOHO_SEND_MAIL_TOKEN');
      } else {
        const endpoint = new URL('https://cpaas.zoho.in/v1.1/email');
        const startedAt = Date.now();
        const signal = AbortSignal.timeout(15_000);
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            redirect: 'manual',
            signal,
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              Authorization: `Zoho-enczapikey ${token}`,
            },
            body: JSON.stringify({
              from: { address: this.env.ZOHO_CPAAS_FROM_EMAIL?.trim() || 'vayuthon@genmitra.com', name: EVENT_NAME },
              to: [{ email_address: { address: payload.to } }],
              subject: payload.subject,
              ...(payload.text ? { textbody: payload.text } : {}),
              ...(payload.html ? { htmlbody: payload.html } : {}),
            }),
          });
          if (response.ok) {
            const data = await response.json().catch(() => null) as { request_id?: string } | null;
            result = { success: true, id: data?.request_id };
          } else {
            const redirected = [301, 302, 303, 307, 308].includes(response.status);
            const details = redirected ? null : await response.json().catch(() => null) as {
              data?: { error_code?: unknown };
              error?: { code?: unknown };
            } | null;
            const code = details?.data?.error_code ?? details?.error?.code;
            console.warn('[ReminderService] Zoho CPaaS rejected request', {
              hostname: endpoint.hostname,
              elapsedMs: Date.now() - startedAt,
              status: response.status,
              redirected,
              zohoCode: typeof code === 'string' && /^(?:TM|EM)_[0-9]{3,8}$/.test(code) ? code : undefined,
            });
            result = { success: false, error: `Zoho CPaaS HTTP ${response.status}` };
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          let reason = 'unknown';
          if (signal.aborted) reason = 'timeout';
          else if (/header|invalid character|bytestring/i.test(message)) reason = 'invalid_request';
          else if (/dns|resolve host/i.test(message)) reason = 'dns';
          else if (/tls|ssl|certificate/i.test(message)) reason = 'tls';
          else if (/network|connect|fetch failed/i.test(message)) reason = 'network';
          console.warn('[ReminderService] Zoho CPaaS delivery request failed', {
            hostname: endpoint.hostname,
            elapsedMs: Date.now() - startedAt,
            reason,
            exceptionType: error instanceof TypeError ? 'TypeError' : error instanceof DOMException ? 'DOMException' : error instanceof Error ? 'Error' : 'unknown',
          });
          result = { success: false, error: 'Zoho CPaaS delivery request failed.' };
        }
      }
    } else if (provider === 'zoho') {
      const host = this.env.ZOHO_SMTP_HOST?.trim();
      const username = this.env.ZOHO_SMTP_USER?.trim();
      const password = this.env.ZOHO_SMTP_PASS;
      if (!host || !username || !password) {
        result = { success: false, error: 'Zoho SMTP requires ZOHO_SMTP_HOST, ZOHO_SMTP_USER, and ZOHO_SMTP_PASS.' };
      } else {
        try {
          const id = await sendZohoMail({
            host,
            username,
            password,
            from: this.env.FROM_EMAIL?.trim() || username,
            to: payload.to,
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          });
          result = { success: true, id };
        } catch (err) {
          const error = err instanceof Error && err.message.startsWith('Zoho SMTP')
            ? err.message
            : 'Zoho SMTP connection failed.';
          result = { success: false, error };
        }
      }
      if (!result.success) console.warn(`[ReminderService] ${result.error}`);
    } else if (provider === 'sendgrid' && this.env.SENDGRID_API_KEY) {
      try {
        const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.env.SENDGRID_API_KEY}`,
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: payload.to }] }],
            from: { email: this.env.FROM_EMAIL || 'vayuthon@genmitra.com', name: 'VAYUTHON 2026' },
            subject: payload.subject,
            content: [
              { type: 'text/plain', value: payload.text },
              { type: 'text/html', value: payload.html },
            ],
          }),
        });
        if (response.ok) {
          result = { success: true };
        } else {
          const errText = await response.text();
          console.error(`[ReminderService] SendGrid delivery failed (HTTP ${response.status}): ${errText}`);
          result = { success: false, error: `SendGrid HTTP ${response.status}` };
        }
      } catch (err: any) {
        console.error('[ReminderService] SendGrid delivery exception:', err);
        result = { success: false, error: err.message };
      }
    } else if (provider === 'resend' && this.env.RESEND_API_KEY) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: this.env.FROM_EMAIL || 'vayuthon@genmitra.com',
            to: payload.to,
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          }),
        });
        if (response.ok) {
          const data: any = await response.json();
          result = { success: true, id: data?.id };
        } else {
          const errText = await response.text();
          console.error(`[ReminderService] Resend delivery failed (HTTP ${response.status}): ${errText}`);
          result = { success: false, error: `Resend HTTP ${response.status}` };
        }
      } catch (err: any) {
        console.error('[ReminderService] Resend delivery exception:', err);
        result = { success: false, error: err.message };
      }
    } else if (provider === 'brevo' && this.env.BREVO_API_KEY) {
      try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'api-key': this.env.BREVO_API_KEY,
          },
          body: JSON.stringify({
            sender: { email: this.env.FROM_EMAIL || 'vayuthon@genmitra.com', name: EVENT_NAME },
            to: [{ email: payload.to }],
            subject: payload.subject,
            ...(payload.html ? { htmlContent: payload.html } : { textContent: payload.text }),
          }),
        });
        if (response.ok) {
          const { messageId } = await response.json() as { messageId?: string };
          result = { success: true, id: messageId };
        } else {
          const details = await response.json().catch(() => null) as { message?: unknown } | null;
          const message = typeof details?.message === 'string' ? details.message : '';
          let error = `Brevo HTTP ${response.status}`;
          if (response.status === 401 || response.status === 403) {
            if (/unrecogni[sz]ed ip|unauthori[sz]ed ip|ip address.*(?:block|not authorized)/i.test(message)) {
              error += ': Brevo blocked the Worker’s outbound IP. Check Brevo Authorized IPs.';
            } else if (/key not found|invalid (?:api )?key|key.*(?:inactive|expired|disabled|invalid)/i.test(message)) {
              error += ': Brevo rejected the API key. Check the Worker secret.';
            } else if (/access denied for resource|permission/i.test(message)) {
              error += ': Check the API key’s Transactional email permission in Brevo.';
            }
          }
          console.error(`[ReminderService] ${error}`);
          result = { success: false, error };
        }
      } catch {
        console.error('[ReminderService] Brevo delivery request failed.');
        result = { success: false, error: 'Brevo delivery request failed.' };
      }
    } else if (configuredProvider) {
      const supported = ['brevo', 'resend', 'sendgrid'].includes(configuredProvider);
      result = {
        success: false,
        error: supported
          ? `Missing ${configuredProvider.toUpperCase()}_API_KEY`
          : 'Unsupported EMAIL_PROVIDER. Use zoho, zoho-cpaas, brevo, resend, or sendgrid.',
      };
      console.warn(`[ReminderService] Email delivery skipped: ${result.error}`);
    } else if (this.env.ALLOW_SIMULATED_EMAILS === 'true' && !isProduction) {
      console.log(`[ReminderService] Simulated delivery: ${payload.templateType}`);
      result = { success: true, id: 'simulated-id' };
    } else {
      console.warn(`[ReminderService] Email delivery skipped: No email provider API key configured${isProduction ? ' (simulated emails disallowed in production)' : ''}.`);
      result = { success: false, error: 'No email API key configured.' };
    }

    // 2. Record audit log into Database / mockStorage with delivery result
    await this.db.logSentEmail({
      editionSlug,
      recipientEmail: payload.to.toLowerCase(),
      templateType: payload.templateType,
      teamId: payload.teamId,
      subject: payload.subject,
      metadata: {
        ...(payload.metadata || {}),
        success: result.success,
        error: result.error || null,
      },
    });

    return result;
  }

  async buildReminderContent(params: {
    team: any;
    stage: number;
    placesLeft: number | null;
    capacityLimit: number | null;
  }) {
    const { team, stage, placesLeft, capacityLimit } = params;
    const siteUrl = (this.env.PUBLIC_SITE_URL || 'http://localhost:4321').replace(/\/+$/, '');
    const apiBase = (this.env.API_BASE_URL || 'http://localhost:8787').replace(/\/+$/, '');
    const token = await this.generateToken(team.id);

    const registrationStage = squadFollowUpStage(team);
    const hasCheckout = registrationStage === 'payment_pending';
    const needsSquadReview = registrationStage === 'squad_incomplete' || registrationStage === 'waitlisted';
    const actionUrl = `${siteUrl}/dashboard/#${needsSquadReview ? 'squad' : 'payment'}`;
    const actionLabel = needsSquadReview ? 'Review squad registration' : hasCheckout ? 'Continue payment' : 'Start checkout';
    const stageMessage = needsSquadReview
      ? 'Your squad registration is not complete. Open your dashboard to check what is still needed.'
      : hasCheckout
        ? 'Checkout started, but payment is not confirmed. If you were already charged, check payment status before trying again.'
        : 'Your squad is saved, but checkout has not started. Choose a payment method when you are ready.';
    const unsubscribeUrl = `${apiBase}/api/registrations/unsubscribe?teamId=${team.id}&token=${token}`;

    const feedbackUrl = (reason: string) =>
      `${apiBase}/api/registrations/feedback?teamId=${team.id}&reason=${encodeURIComponent(reason)}&token=${token}`;

    const placesText = placesLeft !== null
      ? `${placesLeft} places remaining`
      : 'Places are filling fast';

    let subject = 'Complete payment to confirm your place at VAYUTHON 2026';
    let headline = 'Complete payment to confirm your place.';
    let urgencyNote = 'Your place is confirmed only after payment. Squad places are allocated on a first-to-confirm basis.';

    if (stage === 1) {
      subject = 'Complete payment to confirm your place at VAYUTHON 2026';
      headline = 'Complete payment to confirm your place.';
    } else if (stage === 2) {
      subject = placesLeft !== null
        ? `Places update: ${placesLeft} places left for VAYUTHON 2026`
        : 'Places are filling up fast for VAYUTHON 2026';
      headline = `Complete payment to confirm your place · ${placesText}`;
    } else if (stage === 3) {
      subject = placesLeft !== null
        ? `Only ${placesLeft} places left for VAYUTHON 2026`
        : 'Only a few places left for VAYUTHON 2026';
      headline = placesLeft !== null
        ? `Only ${placesLeft} places left`
        : 'Places running low';
    } else {
      subject = 'Final reminder: Confirm your squad for VAYUTHON 2026';
      headline = 'Final reminder: Confirm your squad registration';
      urgencyNote = placesLeft !== null
        ? `This is your final reminder. Only ${placesLeft} places left before the limit is reached.`
        : 'This is your final reminder to check your squad registration.';
    }

    if (needsSquadReview && stage === 1) {
      subject = 'Review your squad registration for VAYUTHON 2026';
      headline = 'Review your squad registration.';
    }

    const text = [
      `Hi ${team.captain_name || 'Captain'},`,
      '',
      headline,
      '',
      `Squad: ${team.team_name}`,
      stageMessage,
      `Live status: ${placesText}`,
      '',
      urgencyNote,
      '',
      `${actionLabel}: ${actionUrl}`,
      '',
      'What stopped you from completing registration? Let us know with one click:',
      `- Price: ${feedbackUrl('Price')}`,
      `- Teammates: ${feedbackUrl('Teammates')}`,
      `- Dates: ${feedbackUrl('Dates')}`,
      `- Other: ${feedbackUrl('Other')}`,
      '',
      '---',
      `Unsubscribe from reminder emails: ${unsubscribeUrl}`,
    ].join('\n');

    const html = renderEventEmail({
      subject,
      label: 'Squad confirmation',
      heading: headline,
      body: `<p>Hi <strong>${escapeEmailHtml(team.captain_name || 'Captain')}</strong>,</p>
        <p><strong>Squad:</strong> ${escapeEmailHtml(team.team_name)}</p>
        <p>${escapeEmailHtml(stageMessage)}</p>
        <p><strong>Live places status:</strong> ${escapeEmailHtml(placesText)}.</p>
        <p>${escapeEmailHtml(urgencyNote)} Saving a squad or starting checkout does not reserve a place.</p>`,
      action: { url: actionUrl, label: actionLabel },
      closingNote: `What stopped you from completing registration? ${['Price', 'Teammates', 'Dates', 'Other'].map((reason) => emailLink(feedbackUrl(reason), reason)).join(' &middot; ')}.<br>
        Reminder ${stage} of up to 4. ${emailLink(unsubscribeUrl, 'Unsubscribe from reminder emails')}.`,
    });

    return { subject, text, html };
  }

  async processAbandonedReminders(editionSlug?: string, referenceNow: Date = new Date()): Promise<{
    processed: number;
    sent: number;
    skipped: number;
    dailyCapReached?: boolean;
  }> {
    const slug = editionSlug || this.env.EDITION_SLUG || '2026';
    const config = await this.db.getEventConfig(slug);

    const startedAt = performance.now();
    const cutoffReached = () => registrationCutoffReached(config.registration_close_at,
      referenceNow.getTime() + performance.now() - startedAt);
    if (config.abandoned_reminders_enabled === false || cutoffReached()) {
      return { processed: 0, sent: 0, skipped: 0 };
    }

    const capacity = await this.db.getRegistrationCapacity(slug, config);
    const unpaid = await this.db.getUnpaidRegistrations(slug);

    let sent = 0;
    let skipped = 0;

    const intervals = config.abandoned_reminders_config?.intervals_hours || [1, 24, 72];
    const lowCapThreshold = config.abandoned_reminders_config?.low_capacity_threshold ?? 10;
    const finalCloseHours = config.abandoned_reminders_config?.final_reminder_hours_before_close ?? 24;
    const dailyCap = Number(config.abandoned_reminders_config?.daily_cap ?? 100);
    const PER_RUN_CAP = 20;

    // Check daily cap
    const dailySent = await this.db.getDailySentReminderCount(slug);
    if (dailySent >= dailyCap) {
      console.log(`[ReminderService] Daily reminder cap reached (${dailySent}/${dailyCap}). Skipping execution.`);
      return { processed: unpaid.length, sent: 0, skipped: unpaid.length, dailyCapReached: true };
    }

    const remainingDailyQuota = Math.max(0, dailyCap - dailySent);
    const maxAllowedThisRun = Math.min(PER_RUN_CAP, remainingDailyQuota);

    const enabledAtStr = config.abandoned_reminders_enabled_at;
    const enabledAt = enabledAtStr ? new Date(enabledAtStr).getTime() : 0;

    // Invariant: Send at most one email per squad per cron run
    const sentSquadIdsThisRun = new Set<string>();
    const sentEmailsThisRun = new Set<string>();

    for (const team of unpaid) {
      if (cutoffReached()) break;
      // Enforce per-run cap (20 emails) and daily quota
      if (sent >= maxAllowedThisRun) {
        skipped++;
        continue;
      }

      // 0. Only apply to registrations created after the feature was enabled
      const createdAtStr = team.created_at;
      const createdAt = createdAtStr ? new Date(createdAtStr).getTime() : 0;
      if (enabledAt > 0 && createdAt > 0 && createdAt < enabledAt) {
        skipped++;
        continue;
      }

      // Enforce at most one email per squad per cron run
      const captainEmail = (team.captain_email || '').toLowerCase().trim();
      if (sentSquadIdsThisRun.has(team.id) || (captainEmail && sentEmailsThisRun.has(captainEmail))) {
        skipped++;
        continue;
      }

      // Enforce minimum gap of at least 24 hours between any two reminders to the same squad
      if (team.last_reminder_sent_at) {
        const lastSentMs = new Date(team.last_reminder_sent_at).getTime();
        const hoursSinceLastReminder = (referenceNow.getTime() - lastSentMs) / (1000 * 60 * 60);
        if (hoursSinceLastReminder < 24) {
          skipped++;
          continue;
        }
      }

      // 1. Invariants: Confirmed or checked_in squads must NEVER receive reminders
      if (['confirmed', 'checked_in', 'cancelled', 'canceled', 'waitlisted'].includes(String(team.status || '').toLowerCase())) {
        skipped++;
        continue;
      }
      if (Array.isArray(team.payments) && team.payments.some((p: any) => p.status === 'success' || p.status === 'paid')) {
        skipped++;
        continue;
      }

      // 2. Unsubscribe must be respected
      if (team.unsubscribed_from_reminders) {
        skipped++;
        continue;
      }

      // 3. Max 4 emails
      const sentCount = Number(team.reminders_sent_count || 0);
      if (sentCount >= 4) {
        skipped++;
        continue;
      }

      // Calculate timing
      const refTimeStr = team.checkout_started_at || team.created_at;
      const refTime = refTimeStr ? new Date(refTimeStr).getTime() : 0;
      if (!refTime) {
        skipped++;
        continue;
      }

      const elapsedHours = (referenceNow.getTime() - refTime) / (1000 * 60 * 60);

      let eligibleStage: number | null = null;

      if (sentCount === 0 && elapsedHours >= (intervals[0] ?? 1)) {
        eligibleStage = 1;
      } else if (sentCount === 1 && elapsedHours >= (intervals[1] ?? 24)) {
        eligibleStage = 2;
      } else if (sentCount === 2 && elapsedHours >= (intervals[2] ?? 72)) {
        eligibleStage = 3;
      } else if (sentCount === 3) {
        // Stage 4: Shortly before registration closes or when places run low
        const placesLow = capacity.limit !== null && capacity.remaining !== null && capacity.remaining <= lowCapThreshold;
        let shortlyBeforeClose = false;
        if (config.registration_close_at) {
          const closeTime = new Date(config.registration_close_at).getTime();
          const hoursUntilClose = (closeTime - referenceNow.getTime()) / (1000 * 60 * 60);
          if (hoursUntilClose > 0 && hoursUntilClose <= finalCloseHours) {
            shortlyBeforeClose = true;
          }
        }
        if (placesLow || shortlyBeforeClose) {
          eligibleStage = 4;
        }
      }

      if (!eligibleStage) {
        skipped++;
        continue;
      }

      // Pull current live capacity at send time!
      const liveCapacity = await this.db.getRegistrationCapacity(slug, config);

      const content = await this.buildReminderContent({
        team,
        stage: eligibleStage,
        placesLeft: liveCapacity.remaining,
        capacityLimit: liveCapacity.limit,
      });

      if (cutoffReached()) break;
      const sendResult = await this.sendEmail({
        to: team.captain_email,
        subject: content.subject,
        text: content.text,
        html: content.html,
        templateType: `reminder_${eligibleStage}`,
        teamId: team.id,
        metadata: {
          stage: eligibleStage,
          placesLeft: liveCapacity.remaining,
          sentCount: sentCount + 1,
        },
      });

      if (!sendResult.success) {
        console.warn('[ReminderService] Abandoned-registration reminder delivery failed');
        skipped++;
        continue;
      }

      await this.db.updateTeamReminder(team.id, {
        reminders_sent_count: sentCount + 1,
        last_reminder_sent_at: referenceNow.toISOString(),
      });

      sentSquadIdsThisRun.add(team.id);
      if (captainEmail) sentEmailsThisRun.add(captainEmail);

      sent++;
    }

    return { processed: unpaid.length, sent, skipped };
  }

  async sendManualReminder(teamId: string): Promise<{ success: boolean; message: string }> {
    const slug = this.env.EDITION_SLUG || '2026';
    const config = await this.db.getEventConfig(slug);
    const unpaid = await this.db.getUnpaidRegistrations(slug);
    const team = unpaid.find((t: any) => t.id === teamId);

    if (!team) {
      throw new Error('Squad not found or already confirmed.');
    }
    if (['cancelled', 'canceled'].includes(String(team.status || '').toLowerCase())) {
      throw new Error('This squad was cancelled. No reminders can be sent.');
    }
    if (['confirmed', 'checked_in'].includes(team.status)) {
      throw new Error('Squad payment is already confirmed. No reminders can be sent.');
    }
    if (team.unsubscribed_from_reminders) {
      throw new Error('This user has unsubscribed from reminder emails.');
    }
    const currentCount = Number(team.reminders_sent_count || 0);
    if (currentCount >= 4) {
      throw new Error('Maximum of 4 reminders have already been sent to this squad.');
    }

    const nextStage = Math.min(4, currentCount + 1);
    const liveCapacity = await this.db.getRegistrationCapacity(slug, config);

    const content = await this.buildReminderContent({
      team,
      stage: nextStage,
      placesLeft: liveCapacity.remaining,
      capacityLimit: liveCapacity.limit,
    });

    const sendResult = await this.sendEmail({
      to: team.captain_email,
      subject: content.subject,
      text: content.text,
      html: content.html,
      templateType: `reminder_${nextStage}`,
      teamId: team.id,
      metadata: {
        stage: nextStage,
        placesLeft: liveCapacity.remaining,
        sentCount: currentCount + 1,
        manual: true,
      },
    });

    if (!sendResult.success) {
      throw new Error(`Failed to deliver reminder email: ${sendResult.error}`);
    }

    await this.db.updateTeamReminder(team.id, {
      reminders_sent_count: currentCount + 1,
      last_reminder_sent_at: new Date().toISOString(),
    });

    return { success: true, message: `Reminder ${nextStage} sent successfully.` };
  }

  async notifyWaitlistedUsers(editionSlug?: string): Promise<{ count: number }> {
    const slug = editionSlug || this.env.EDITION_SLUG || '2026';
    const waitlist = await this.db.getWaitlist(slug);
    const waiting = waitlist.filter((w: any) => w.status === 'waiting');
    const siteUrl = (this.env.PUBLIC_SITE_URL || 'http://localhost:4321').replace(/\/+$/, '');

    let notifiedCount = 0;
    for (const entry of waiting) {
      const subject = 'Places have opened up for VAYUTHON 2026! Register now';
      const registerUrl = `${siteUrl}/#register`;
      const text = [
        `Hi ${entry.name},`,
        '',
        'Great news! Additional squad registration capacity has opened up for VAYUTHON 2026.',
        '',
        'Squad places are filled on a first-come, first-confirmed basis upon payment completion.',
        `Register your squad now before places fill again: ${registerUrl}`,
        '',
        'Best regards,',
        'VAYUTHON Organising Team',
      ].join('\n');

      const html = renderEventEmail({
        subject,
        label: 'Waitlist update',
        heading: 'Registration places are available',
        body: `<p>Hi <strong>${escapeEmailHtml(entry.name)}</strong>,</p>
          <p>Additional squad registration capacity has opened up for VAYUTHON 2026.</p>
          <p>Places are confirmed in order of payment completion.</p>`,
        action: { url: registerUrl, label: 'Register your squad' },
      });

      const sendResult = await this.sendEmail({
        to: entry.email,
        subject,
        text,
        html,
        templateType: 'waitlist_opening',
        metadata: { waitlistId: entry.id },
      });

      if (sendResult.success) {
        await this.db.markWaitlistNotified(entry.id);
        notifiedCount++;
      } else {
        console.warn('[ReminderService] Waitlist notification delivery failed');
      }
    }

    return { count: notifiedCount };
  }

  async processWorkflowEmails() {
    const edition = this.env.EDITION_SLUG || '2026';
    const siteUrl = (this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    const messages: Record<string, { heading: string; detail: string }> = {
      project_report_ready: { heading: 'Your Vayuthon Project Report is ready', detail: 'Sign in to read your project feedback and save a copy from Project Report in your dashboard.' },
      waitlist_signup: { heading: 'You’re on the waitlist', detail: 'We’ll email you if spots open up.' },
      accommodation_pending: { heading: 'Accommodation request received', detail: accommodationReceipt },
      accommodation_approved: {
        heading: 'Accommodation request approved',
        detail: `Check in on ${accommodationCheckInDate} during your selected arrival window. ${accommodationPolicy.packing}`,
      },
      accommodation_on_hold: {
        heading: 'Accommodation request on hold',
        detail: 'Your allotment is awaiting confirmation. Check the Accommodation dashboard for the latest status.',
      },
      team_edit_deadline: { heading: 'Team edits close soon', detail: 'Review your squad details and make any corrections before the deadline.' },
      team_join_pending: { heading: 'Squad join request needs review', detail: 'Open your dashboard to review the request.' },
      team_join_approved: { heading: 'Squad join request approved', detail: 'The squad roster has been updated.' },
      team_join_rejected: { heading: 'Squad join request declined', detail: 'The request has been closed.' },
      team_transfer_awaiting_member: { heading: 'Squad transfer needs your response', detail: 'Review the proposed transfer in your dashboard.' },
      team_transfer_awaiting_captain: { heading: 'Incoming squad transfer needs review', detail: 'The member accepted the proposed transfer. Open your dashboard to review it.' },
      team_transfer_approved: { heading: 'Squad transfer approved', detail: 'The squad rosters have been updated.' },
      team_transfer_rejected: { heading: 'Squad transfer declined', detail: 'The request has been closed.' },
      team_captain_awaiting_member: { heading: 'Captaincy handover needs your response', detail: 'Review the proposed handover in your dashboard.' },
      team_captain_approved: { heading: 'Captaincy handover approved', detail: 'The squad captain has been updated.' },
      team_captain_rejected: { heading: 'Captaincy handover declined', detail: 'The request has been closed.' },
    };
    const formatDeadline = new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
    });

    for (const job of await this.db.workflowEmails.claim(edition)) {
      try {
        const message = messages[job.event_type];
        if (!message) throw new Error('Unknown workflow email type.');
        const { heading } = message;
        const waitlist = job.event_type === 'waitlist_signup';
        const projectReport = job.event_type === 'project_report_ready';
        const detail = job.deadline
          ? `Deadline: ${formatDeadline.format(new Date(job.deadline))} IST. ${message.detail}`
          : message.detail;
        const accommodation = job.event_type.startsWith('accommodation_');
        const action = waitlist
          ? { url: siteUrl, label: 'Visit event website' }
          : accommodation
            ? { url: `${siteUrl}/dashboard/#accommodation`, label: 'Open accommodation dashboard' }
            : projectReport
              ? { url: `${siteUrl}/dashboard/#project-report`, label: 'Open project report' }
              : { url: `${siteUrl}/dashboard/`, label: 'Open squad dashboard' };
        const subject = `${heading} · ${EVENT_NAME}`;
        const squad = job.team_id ? `Squad: ${job.team_name}` : '';
        const result = await this.sendEmail({
          to: job.recipient,
          subject,
          text: [heading, squad, detail, action.url].filter(Boolean).join('\n\n'),
          html: renderEventEmail({
            subject,
            label: projectReport ? 'Project report' : waitlist ? 'Registration waitlist' : accommodation ? 'Accommodation' : 'Squad management',
            heading,
            body: `${squad ? `<p>${escapeEmailHtml(squad)}</p>` : ''}<p>${escapeEmailHtml(detail)}</p>`,
            action,
          }),
          templateType: job.event_type,
          teamId: job.team_id ?? undefined,
          metadata: { workflowEmailId: job.id },
        });
        if (result.success) {
          await this.db.workflowEmails.markSent(job.id, job.attempts);
        } else {
          console.warn('[Workflow email] Delivery failed', { jobId: job.id, attempt: job.attempts });
        }
      } catch {
        console.warn('[Workflow email] Processing failed', { jobId: job.id, attempt: job.attempts });
      }
    }
  }

  async sendPaymentConfirmationEmail(params: {
    teamId: string;
    teamName: string;
    captainEmail: string;
    captainName: string;
    referralCode?: string;
    fee: number;
    plan?: string;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const code = params.referralCode || 'VAYU2026';
    const siteUrl = this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL;
    const referralLink = buildReferralLink(code, siteUrl);
    const waUrl = buildWhatsAppShareUrl(referralLink);

    const subject = `Payment Confirmed: ${params.teamName} is locked in for ${EVENT_NAME}!`;
    const hasMeals = params.plan === 'team_pass_meals';
    const { team_pass: regular, team_pass_meals: meals } = REGISTRATION_PLANS;
    const planName = hasMeals ? meals.name : regular.name;
    const price = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    const mealText = hasMeals ? 'Lunch and dinner on 19 Dec are included for all registered members.' : 'Food stalls on-site, pay at stall.';
    const text = `Hi ${params.captainName},\n\n` +
      `Your payment of ₹${params.fee} for squad "${params.teamName}" has been confirmed! Welcome to ${EVENT_NAME} (${EVENT_DATES}) at Chalapathi University, Guntur.\n\n` +
      `Plan: ${planName}. Price paid: ₹${params.fee}. ${mealText}\n\n` +
      `Invite other squads & friends to build alongside you!\n` +
      `Your squad referral link: ${referralLink}\n` +
      `Share on WhatsApp: ${waUrl}\n\n` +
      `View your squad dashboard at ${siteUrl}/dashboard\n\n` +
      `- The VAYUTHON 2026 Team`;

    const html = renderEventEmail({
      subject,
      label: 'Payment confirmed',
      heading: 'Your squad is confirmed',
      body: `<p>Hi <strong>${escapeEmailHtml(params.captainName)}</strong>,</p>
        <p>Your squad <strong>${escapeEmailHtml(params.teamName)}</strong> is confirmed for ${EVENT_NAME} (${EVENT_DATES}) at Chalapathi University.</p>
        <p><strong>Plan:</strong> ${escapeEmailHtml(planName)}<br>
        <strong>Price paid:</strong> ${price.format(params.fee)}<br>
        <strong>Food:</strong> ${mealText}</p>
        <p>Squads you invite can choose ${escapeEmailHtml(regular.name)} at ${price.format(regular.price)} per team or ${escapeEmailHtml(meals.name)} at ${price.format(meals.price)} per team. ${escapeEmailHtml(meals.name)} includes lunch and dinner on 19 Dec for all registered members.</p>`,
      action: { url: `${siteUrl}/dashboard`, label: 'Open squad dashboard' },
      closingNote: `Invite other squads with ${emailLink(referralLink, 'your referral link')} or ${emailLink(waUrl, 'share on WhatsApp')}.`,
    });

    return this.sendEmail({
      to: params.captainEmail,
      subject,
      text,
      html,
      templateType: 'payment_confirmation',
      teamId: params.teamId,
      metadata: { referralCode: code, referralLink },
    });
  }

  async sendAmbassadorApplicationAck(params: {
    email: string;
    name: string;
    type: string;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const siteUrl = (this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    const typeLabel = params.type === 'influencer' ? 'Creator / Influencer' : 'Campus Ambassador';
    const subject = `Application Received: ${EVENT_NAME} Ambassador Program`;

    const text = `Hi ${params.name},\n\n` +
      `Thank you for applying to join the official ${EVENT_NAME} Ambassador Program as a ${typeLabel}!\n\n` +
      `Our organizing committee is currently reviewing your profile and reach. We will notify you via email as soon as your application is reviewed.\n\n` +
      `In the meantime, you can follow event updates and prize announcements at ${siteUrl}/ambassadors\n\n` +
      `Best regards,\n` +
      `The ${EVENT_NAME} Team`;

    const html = renderEventEmail({
      subject,
      label: 'Application received',
      heading: 'We received your application',
      body: `<p>Hi <strong>${escapeEmailHtml(params.name)}</strong>,</p>
        <p>Thank you for applying to be a <strong>${typeLabel}</strong> for ${EVENT_NAME} (${EVENT_DATES}).</p>
        <p>Our organising team is reviewing your application. We’ll email you once a decision is made. If approved, you’ll receive your referral link, promotional assets, and access to track your referrals.</p>`,
      action: { url: `${siteUrl}/ambassadors`, label: 'View ambassador programme' },
    });

    return this.sendEmail({
      to: params.email,
      subject,
      text,
      html,
      templateType: 'ambassador_application_ack',
      metadata: { type: params.type },
    });
  }

  async sendAmbassadorApprovalEmail(params: {
    email: string;
    name: string;
    type: string;
    referralCode: string;
    milestoneThresholds?: Array<number | { threshold: number; reward_label?: string }>;
    setupLink?: string;
    existingAccount?: boolean;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const siteUrl = (this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    const referralLink = buildReferralLink(params.referralCode, siteUrl);
    const waUrl = buildWhatsAppShareUrl(referralLink);
    const leaderboardUrl = `${siteUrl}/ambassadors`;
    const typeLabel = params.type === 'influencer' ? 'Creator / Influencer' : 'Campus Ambassador';
    const thresholds = (params.milestoneThresholds || [5, 10, 20]).map((item) => typeof item === 'number' ? { threshold: item, reward_label: '' } : { threshold: item.threshold, reward_label: String(item.reward_label || '').trim() });
    const milestoneText = thresholds.map((item) => `- ${item.threshold} confirmed squads${item.reward_label ? `: ${item.reward_label}` : ''}`).join('\n');
    const loginUrl = `${siteUrl}/ambassadors/login`;
    const setupLinkText = params.setupLink
      ? `\nSet your account password using this one-time link: ${params.setupLink}\nAfter setup, sign in at ${loginUrl}.\n`
      : params.existingAccount
        ? `\nSign in at ${loginUrl} using your existing Vayuthon password. If you have forgotten it, contact the organisers to request a reset link.\n`
        : '';

    const subject = `Congratulations! You're an Official ${EVENT_NAME} Ambassador`;

    const text = `Hi ${params.name},\n\n` +
      `Great news! Your application to represent ${EVENT_NAME} as an official ${typeLabel} has been APPROVED.\n\n` +
      `Your Exclusive Referral Code: ${params.referralCode}\n` +
      `Your Shareable Referral Link: ${referralLink}\n\n` +
      `Registration: Team Pass is ₹499 per team. Team Pass + Meals is ₹1,199 per team and includes lunch and dinner on 19 Dec for all registered members.\n\n` +
      `Share immediately on WhatsApp: ${waUrl}\n\n` +
      `Milestones:\n` + milestoneText + '\n' + setupLinkText + '\n' +
      `Track your rank and paid referrals on the live leaderboard: ${leaderboardUrl}\n\n` +
      `- The ${EVENT_NAME} Team`;

    const html = renderEventEmail({
      subject,
      label: 'Application approved',
      heading: 'Your ambassador application is approved',
      body: `<p>Hi <strong>${escapeEmailHtml(params.name)}</strong>,</p>
        <p>Welcome to the ${EVENT_NAME} programme as a <strong>${typeLabel}</strong>.</p>
        <p><strong>Referral code:</strong> ${escapeEmailHtml(params.referralCode)}<br>
        <strong>Referral link:</strong> ${emailLink(referralLink, referralLink)}<br>
        ${emailLink(waUrl, 'Share on WhatsApp')}</p>
        <p>Team Pass is ₹499 per team. Team Pass + Meals is ₹1,199 per team and includes lunch and dinner on 19 Dec for all registered members.</p>
        <p><strong>Milestones</strong></p>
        <ul>${thresholds.map((item) => `<li>${item.threshold} confirmed squads${item.reward_label ? `: ${escapeEmailHtml(item.reward_label)}` : ''}</li>`).join('')}</ul>
        ${params.setupLink
          ? `<p>Use the one-time link below to set your password. After setup, sign in to ${emailLink(loginUrl, 'your ambassador portal')}.</p>`
          : params.existingAccount
            ? '<p>Sign in with your existing Vayuthon password. Contact the organisers if you need a reset link.</p>'
            : ''}`,
      action: params.setupLink
        ? { url: params.setupLink, label: 'Set your ambassador account password' }
        : { url: loginUrl, label: 'Open ambassador portal' },
      closingNote: `Track your paid referrals on the ${emailLink(leaderboardUrl, 'live leaderboard')}.`,
    });

    return this.sendEmail({
      to: params.email,
      subject,
      text,
      html,
      templateType: 'ambassador_approval',
      metadata: { referralCode: params.referralCode, referralLink },
    });
  }

  async sendAmbassadorMilestoneEmail(params: {
    email: string;
    name: string;
    threshold: number;
    paidCount: number;
    rank: number | null;
    nextMilestone: number | null;
    rewardLabel?: string;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const reward = params.rewardLabel?.trim();
    const next = params.nextMilestone ? `Your next milestone is ${params.nextMilestone} confirmed squads.` : 'You have reached every configured milestone.';
    const rank = params.rank ? `Your current category rank is #${params.rank}.` : 'Your category rank will appear on the live leaderboard.';
    const rewardText = reward ? `\nMilestone reward: ${reward}` : '';
    const subject = `You reached ${params.threshold} confirmed referral squads`;
    const text = `Hi ${params.name},\n\nCongratulations! You now have ${params.paidCount} confirmed paid squad referrals and reached the ${params.threshold}-squad milestone.${rewardText}\n\n${rank}\n${next}\n\n- The ${EVENT_NAME} Team`;
    const html = renderEventEmail({
      subject,
      label: 'Referral milestone',
      heading: 'You reached a referral milestone',
      body: `<p>Hi <strong>${escapeEmailHtml(params.name)}</strong>,</p>
        <p>You now have <strong>${params.paidCount} confirmed paid squad referrals</strong> and have reached the <strong>${params.threshold}-squad milestone</strong>.</p>
        ${reward ? `<p><strong>Milestone reward:</strong> ${escapeEmailHtml(reward)}</p>` : ''}
        <p>${rank}</p><p>${next}</p>`,
    });
    return this.sendEmail({ to: params.email, subject, text, html, templateType: 'ambassador_milestone', metadata: { threshold: params.threshold, paidCount: params.paidCount, rank: params.rank, nextMilestone: params.nextMilestone } });
  }

  async sendAmbassadorRejectionEmail(params: {
    email: string;
    name: string;
    type: string;
    notes?: string | null;
    shareNotes?: boolean;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const siteUrl = (this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    const typeLabel = params.type === 'influencer' ? 'Creator / Influencer' : 'Campus Ambassador';
    const subject = `Update on your ${EVENT_NAME} Ambassador Application`;

    let notesSectionText = '';
    let notesSectionHtml = '';
    if (params.shareNotes && params.notes && params.notes.trim()) {
      notesSectionText = `Feedback from the review team:\n"${params.notes.trim()}"\n\n`;
      notesSectionHtml = `<div style="background: #F1F5F9; border-left: 4px solid #64748B; padding: 12px 16px; margin: 16px 0; font-size: 13.5px; color: #334155;">` +
        `<strong>Review Feedback:</strong> ${escapeEmailHtml(params.notes.trim())}` +
        `</div>`;
    }

    const text = `Hi ${params.name},\n\n` +
      `Thank you for your interest in representing ${EVENT_NAME} as a ${typeLabel}.\n\n` +
      `After carefully reviewing your application against our current cohort capacity, we are unable to approve your application at this time.\n\n` +
      notesSectionText +
      `You are still warmly welcome to form or join a squad and compete at ${EVENT_NAME} on 19–20 Dec 2026.\n\n` +
      `Register your squad here: ${siteUrl}/register\n\n` +
      `Thank you again for your enthusiasm,\n` +
      `The ${EVENT_NAME} Team`;

    const html = renderEventEmail({
      subject,
      label: 'Application update',
      heading: 'An update on your ambassador application',
      body: `<p>Hi <strong>${escapeEmailHtml(params.name)}</strong>,</p>
        <p>Thank you for your interest in joining the ${EVENT_NAME} programme as a <strong>${typeLabel}</strong>.</p>
        <p>We’re unable to approve your ambassador application for this cohort.</p>
        ${notesSectionHtml}
        <p>You’re welcome to participate as a builder.</p>`,
      action: { url: `${siteUrl}/register`, label: 'Register your squad' },
    });

    return this.sendEmail({
      to: params.email,
      subject,
      text,
      html,
      templateType: 'ambassador_rejection',
      metadata: { type: params.type, notesShared: !!params.shareNotes },
    });
  }
}

