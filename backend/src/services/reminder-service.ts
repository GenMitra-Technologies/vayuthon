import { DatabaseService, mockStorage, type SupabaseEnv } from './supabase.ts';
import { generateHmacSha256Hex } from '../utils/crypto.ts';
import {
  buildReferralLink,
  buildWhatsAppShareUrl,
  EVENT_NAME,
  EVENT_DATES,
  DEFAULT_SITE_URL,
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

    // 1. Dispatch via configured provider if live credentials present
    if (this.env.SENDGRID_API_KEY) {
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
    } else if (this.env.RESEND_API_KEY) {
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
    } else if (this.env.ALLOW_SIMULATED_EMAILS === 'true' && !isProduction) {
      console.log(`[ReminderService] Dispatched (simulated) ${payload.templateType} to ${payload.to}: ${payload.subject}`);
      result = { success: true, id: 'simulated-id' };
    } else {
      console.warn(`[ReminderService] Email delivery skipped: No email API key (RESEND_API_KEY or SENDGRID_API_KEY) configured${isProduction ? ' (simulated emails disallowed in production)' : ''}.`);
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

    const resumePaymentUrl = `${siteUrl}/dashboard?action=pay&teamId=${team.id}`;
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
      headline = 'Final reminder: Confirm your place before registration closes';
      urgencyNote = placesLeft !== null
        ? `This is your final reminder. Only ${placesLeft} places left before the limit is reached.`
        : 'This is your final reminder. Registration is closing shortly.';
    }

    const text = [
      `Hi ${team.captain_name || 'Captain'},`,
      '',
      headline,
      '',
      `Squad: ${team.team_name}`,
      `Live status: ${placesText}`,
      '',
      urgencyNote,
      '',
      `Resume payment directly: ${resumePaymentUrl}`,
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

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #0B0F19; background-color: #F8FAFC; margin: 0; padding: 24px; }
    .card { max-width: 580px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 12px; padding: 28px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
    .tag { display: inline-block; font-size: 11px; font-weight: 800; background: #FFF7ED; color: #EA580C; padding: 4px 10px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
    h1 { font-size: 20px; font-weight: 800; margin: 16px 0 8px; color: #0B0F19; }
    .status-badge { background: #EEF2FF; color: #4338CA; border: 1px solid #C7D2FE; padding: 12px 16px; border-radius: 8px; font-weight: 700; margin: 16px 0; }
    .btn { display: inline-block; background: #0B0F19; color: #FFFFFF !important; font-weight: 800; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 8px; margin: 16px 0; border: 1px solid #0B0F19; box-shadow: 2px 2px 0 #FF5500; }
    .feedback-group { margin: 24px 0 16px; padding: 16px; background: #F1F5F9; border-radius: 8px; }
    .feedback-btn { display: inline-block; padding: 6px 12px; margin: 4px; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 12px; font-weight: 600; text-decoration: none; color: #334155; }
    .footer { margin-top: 24px; font-size: 11px; color: #94A3B8; border-top: 1px solid #E2E8F0; padding-top: 14px; }
    .footer a { color: #64748B; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="card">
    <span class="tag">VAYUTHON 2026 // SQUAD CONFIRMATION</span>
    <h1>${headline}</h1>
    <p>Hi <strong>${team.captain_name || 'Captain'}</strong>,</p>
    <p>You registered your squad <strong>${team.team_name}</strong> for VAYUTHON 2026, but checkout has not been completed.</p>
    
    <div class="status-badge">
      📍 Live places status: <strong>${placesText}</strong>
    </div>

    <p style="color: #9A3412; font-weight: 600;">
      Your place is confirmed only after payment. Pending payments do not reserve a place.
    </p>

    <div style="text-align: center; margin: 24px 0;">
      <a href="${resumePaymentUrl}" class="btn">Complete Payment & Confirm Squad →</a>
    </div>

    <div class="feedback-group">
      <div style="font-size: 12px; font-weight: 700; margin-bottom: 8px; color: #475569;">
        What stopped you from completing registration?
      </div>
      <div>
        <a href="${feedbackUrl('Price')}" class="feedback-btn">Price</a>
        <a href="${feedbackUrl('Teammates')}" class="feedback-btn">Teammates</a>
        <a href="${feedbackUrl('Dates')}" class="feedback-btn">Dates</a>
        <a href="${feedbackUrl('Other')}" class="feedback-btn">Other</a>
      </div>
    </div>

    <div class="footer">
      This is automated reminder ${stage} of maximum 4.<br>
      To stop receiving these reminders, <a href="${unsubscribeUrl}">unsubscribe here</a>.
    </div>
  </div>
</body>
</html>
    `;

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

    if (config.abandoned_reminders_enabled === false) {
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
      if (['confirmed', 'checked_in'].includes(team.status)) {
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
        console.warn(`[ReminderService] Skipping reminder counter increment for squad ${team.id} (${team.captain_email}): delivery failed (${sendResult.error})`);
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

      const html = `
<!DOCTYPE html>
<html>
<body style="font-family: sans-serif; line-height: 1.6; color: #0B0F19; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px;">
    <h2 style="margin-top: 0;">Spots Opened Up for VAYUTHON 2026</h2>
    <p>Hi <strong>${entry.name}</strong>,</p>
    <p>Additional registration capacity has been opened for VAYUTHON 2026!</p>
    <p style="color: #ea580c; font-weight: 700;">Places are confirmed only after payment. Act fast before spots fill up again.</p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${registerUrl}" style="background: #0B0F19; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 800; display: inline-block;">Register Your Squad Now →</a>
    </div>
  </div>
</body>
</html>
      `;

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
        console.warn(`[ReminderService] Failed to deliver waitlist notification to ${entry.email}: ${sendResult.error}`);
      }
    }

    return { count: notifiedCount };
  }

  async sendPaymentConfirmationEmail(params: {
    teamId: string;
    teamName: string;
    captainEmail: string;
    captainName: string;
    referralCode?: string;
    fee: number;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    const code = params.referralCode || 'VAYU2026';
    const siteUrl = this.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL;
    const referralLink = buildReferralLink(code, siteUrl);
    const waUrl = buildWhatsAppShareUrl(referralLink);

    const subject = `Payment Confirmed: ${params.teamName} is locked in for ${EVENT_NAME}!`;
    const text = `Hi ${params.captainName},\n\n` +
      `Your payment of ₹${params.fee} for squad "${params.teamName}" has been confirmed! Welcome to ${EVENT_NAME} (${EVENT_DATES}) at Chalapathi University, Guntur.\n\n` +
      `Meals included: Lunch and Dinner for all squad members.\n\n` +
      `Invite other squads & friends to build alongside you!\n` +
      `Your squad referral link: ${referralLink}\n` +
      `Share on WhatsApp: ${waUrl}\n\n` +
      `View your squad dashboard at ${siteUrl}/dashboard\n\n` +
      `- The VAYUTHON 2026 Team`;

    const html = `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #0B0F19;">` +
      `<h2 style="color: #FF5500;">Payment Confirmed!</h2>` +
      `<p>Hi <strong>${params.captainName}</strong>,</p>` +
      `<p>Your squad <strong>${params.teamName}</strong> is officially confirmed for <strong>${EVENT_NAME}</strong> (${EVENT_DATES}) at Chalapathi University!</p>` +
      `<p style="background: #ECFDF5; border: 1px solid #10B981; border-radius: 8px; padding: 12px; color: #065F46;">` +
      `✓ Payment of ₹${params.fee} received. Lunch and dinner are included for your squad.` +
      `</p>` +
      `<div style="background: #FFF7ED; border: 1.5px solid #F97316; border-radius: 12px; padding: 20px; margin: 24px 0; text-align: center;">` +
      `<h3 style="margin: 0 0 8px; color: #9A3412;">Share Your Referral Link</h3>` +
      `<p style="font-size: 13px; color: #7C2D12; margin: 0 0 16px;">` +
      `Bring your peer builders to VAYUTHON 2026. Every squad gets lunch and dinner included.` +
      `</p>` +
      `<div style="font-family: monospace; font-size: 16px; font-weight: bold; background: #FFFFFF; border: 1px dashed #F97316; border-radius: 6px; padding: 10px; margin-bottom: 16px; word-break: break-all;">` +
      `${referralLink}` +
      `</div>` +
      `<a href="${waUrl}" style="background: #25D366; color: #FFFFFF; font-weight: bold; text-decoration: none; padding: 10px 20px; border-radius: 6px; display: inline-block;">` +
      `Share on WhatsApp ↗` +
      `</a>` +
      `</div>` +
      `<p>See your squad schedule, passes, and wifi details in your <a href="${siteUrl}/dashboard">Squad Dashboard</a>.</p>` +
      `</div>`;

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
}

