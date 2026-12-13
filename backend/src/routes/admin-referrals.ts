import { Hono } from 'hono';
import { normalizeReferralMilestones } from '../../../shared/referrals.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { DatabaseService } from '../services/supabase.ts';
import { csvCell } from '../utils/csv.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminReferralsRouter = new Hono<{ Bindings: Record<string, string> }>();

// ============================================================================
// Referrals & Ambassador Management Endpoints
// ============================================================================

adminReferralsRouter.get('/referrals/overview', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const overview = await db.getReferralsOverview(editionSlug);
    return c.json({ success: true, ...overview });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminReferralsRouter.get('/referrals/ambassadors', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const ambassadors = await db.getAllAmbassadors(editionSlug);
    return c.json({ success: true, ambassadors });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminReferralsRouter.get('/referrals/milestones', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, events: await db.getAmbassadorMilestoneEvents(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminReferralsRouter.get('/referrals/exclusions', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, exclusions: await db.getReferralExclusionRecords(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminReferralsRouter.patch('/referrals/milestones/:eventId/reward', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  if (typeof body.rewardGiven !== 'boolean') return c.json({ success: false, error: 'rewardGiven must be true or false' }, 400);
  const db = new DatabaseService(c.env);
  const actor = c.get('user')?.id || 'admin';
  try { return c.json({ success: true, event: await db.setAmbassadorMilestoneReward(c.req.param('eventId'), body.rewardGiven, actor) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 400); }
});

adminReferralsRouter.post('/referrals/milestones/:eventId/resend', async (c) => {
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

adminReferralsRouter.get('/referrals/milestones/export', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const thresholdFilter = Number(c.req.query('threshold')) || null;
  const db = new DatabaseService(c.env);
  try {
    const events = await db.getAmbassadorMilestoneEvents(editionSlug);
    const filtered = thresholdFilter ? events.filter((event: any) => Number(event.threshold) === thresholdFilter) : events;
    const rows = [['Ambassador name','Type','College','Email','Phone','Code','Current paid count','Threshold','Reached at','Still qualifies','Reward label','Reward given','Reward given at','Reward given by']];
    for (const event of filtered as any[]) {
      const ambassador = event.ambassador || event.ambassadors || {};
      const paidCount = ambassador.referral_code ? (await db.getQualifiedReferrals(ambassador.referral_code, null, editionSlug)).length : 0;
      const config = await db.getEventConfig(editionSlug).catch(() => null);
      const rewardLabel = normalizeReferralMilestones(config?.referrals_milestone_thresholds).find((item) => item.threshold === Number(event.threshold))?.reward_label || '';
      rows.push([ambassador.name, ambassador.type, ambassador.college, ambassador.email, ambassador.phone, ambassador.referral_code, paidCount, event.threshold, event.reached_at, event.stillQualifies ? 'yes' : 'no', rewardLabel, event.reward_given ? 'yes' : 'no', event.reward_given_at, event.reward_given_by].map(csvCell));
    }
    return c.text(rows.map((row) => row.join(',')).join('\n'), 200, { 'Content-Type': 'text/csv; charset=UTF-8', 'Content-Disposition': `attachment; filename="vayuthon_referral_milestones_${editionSlug}.csv"` });
  } catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminReferralsRouter.post('/referrals/freeze', async (c) => {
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

adminReferralsRouter.get('/referrals/snapshots', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try { return c.json({ success: true, snapshots: await db.listReferralLeaderboardSnapshots(editionSlug) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 500); }
});

adminReferralsRouter.patch('/referrals/teams/:teamId/exclusion', async (c) => {
  const teamId = c.req.param('teamId');
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  if (body.excluded === true && !String(body.reason || '').trim()) return c.json({ success: false, error: 'A reason is required to exclude a referral.' }, 400);
  const db = new DatabaseService(c.env);
  const actor = c.get('user')?.id || 'admin';
  try { return c.json({ success: true, exclusion: await db.setReferralExclusion(teamId, String(body.reason || ''), actor, body.excluded !== false) }); }
  catch (err: any) { return c.json({ success: false, error: err.message }, 400); }
});

adminReferralsRouter.patch('/referrals/ambassadors/:id', async (c) => {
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

adminReferralsRouter.post('/referrals/ambassadors/:id/resend-email', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const reminder = new ReminderService(c.env);

  try {
    const amb = await db.getAmbassadorById(id);
    if (!amb) {
      return c.json({ success: false, error: 'Ambassador not found' }, 404);
    }
    let emailResult: { success: boolean; error?: string };
    if (amb.status === 'pending' && amb.email_status === 'failed') {
      const config = await db.getEventConfig(amb.edition_slug || '2026');
      if (config.ambassador_application_ack_enabled === false) {
        return c.json({ success: false, error: 'Application acknowledgement emails are disabled.' }, 400);
      }
      emailResult = await reminder.sendAmbassadorApplicationAck({
        email: amb.email,
        name: amb.name,
        type: amb.type,
      });
    } else if (amb.status === 'approved') {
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
    } else {
      return c.json({ success: false, error: 'There is no eligible application email to resend.' }, 400);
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

adminReferralsRouter.post('/referrals/ambassadors/:id/reset-password', async (c) => {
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

adminReferralsRouter.get('/referrals/export', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const ambassadors = await db.getAllAmbassadors(editionSlug);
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
        csvCell(amb.id),
        csvCell(amb.name),
        csvCell(amb.email),
        csvCell(amb.phone),
        csvCell(amb.college),
        csvCell(amb.year),
        csvCell(amb.type),
        csvCell(amb.status),
        csvCell(amb.email_status || 'pending'),
        csvCell(amb.referral_code),
        csvCell(amb.referralLink),
        csvCell(amb.paidCount),
        csvCell(squadNames),
        csvCell(flags),
        csvCell(amb.created_at),
        csvCell(amb.reviewed_at),
        csvCell(amb.notes),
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

adminReferralsRouter.patch('/referrals/config', async (c) => {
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
