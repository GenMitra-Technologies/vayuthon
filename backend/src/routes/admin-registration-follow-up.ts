import { squadFollowUpStage } from '../services/registration-follow-up-stage.ts';
import { Hono } from 'hono';
import { z } from 'zod';
import { broadcastDatabase } from '../services/targeted-broadcasts.ts';
import { DEFAULT_SITE_URL, EVENT_NAME } from '../../../shared/referrals.ts';
import { capacityPercentFilled } from '../../../shared/registration-capacity.ts';
import { DatabaseService } from '../services/supabase.ts';
import { ReminderService } from '../services/reminder-service.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminRegistrationFollowUpRouter = new Hono<{ Bindings: Record<string, string> }>();

// Manager snapshot: a read-only aggregate of current CRM and squad records.
adminRegistrationFollowUpRouter.get('/crm-manager-report', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  try {
    const report = await new DatabaseService(c.env).getCrmManagerReport(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, report });
  } catch {
    return c.json({ success: false, error: 'Unable to load the CRM report.' }, 503);
  }
});

/**
 * GET /api/admin/unpaid-registrations
 * Read unpaid registrations, abandonment feedback summary, and waitlist counts
 */
adminRegistrationFollowUpRouter.get('/unpaid-registrations', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  const [capacity, unpaid, pendingSquadAccounts, waitlist, feedbackSummary] = await Promise.all([
    db.getRegistrationCapacity(editionSlug),
    db.getUnpaidRegistrations(editionSlug),
    db.getPendingSquadAccounts(editionSlug),
    db.getWaitlist(editionSlug),
    db.getAbandonmentFeedbackSummary(editionSlug),
  ]);

  const unpaidItems = unpaid.filter((team: any) => !(team.payments || []).some((payment: any) => payment.status === 'success' && !payment.upgrade_for_plan)).map((t: any) => ({
    id: t.id,
    teamName: t.team_name,
    captainName: t.captain_name,
    captainEmail: t.captain_email,
    captainPhone: t.captain_phone,
    status: t.status,
    registrationStage: squadFollowUpStage(t),
    registeredAt: t.created_at,
    checkoutStartedAt: t.checkout_started_at || null,
    remindersSentCount: Number(t.reminders_sent_count || 0),
    lastReminderSentAt: t.last_reminder_sent_at || null,
    unsubscribed: Boolean(t.unsubscribed_from_reminders),
  }));
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  let grants: Awaited<ReturnType<DatabaseService['waitlistCaptainGrants']>> | null = null;
  if (actor?.role === 'super_admin' && actor.id !== 'system_admin' && !actor.impersonation) {
    grants = await db.waitlistCaptainGrants(editionSlug).catch(() => null);
  }
  const grantByWaitlist = new Map(grants?.map(g => [g.waitlist_id, g.consumed_team_id ? 'used' : 'granted']));
  const pendingSquadItems = pendingSquadAccounts.map((profile: any) => ({
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    phone: profile.phone,
    role: profile.role,
    createdAt: profile.created_at,
  }));
  const waitingCount = waitlist.filter((w: any) => w.status === 'waiting').length;

  return c.json({
    success: true,
    counts: {
      confirmed: capacity.confirmed,
      unpaid: unpaidItems.length,
      pendingSquad: pendingSquadItems.length,
      waitlisted: waitingCount,
      limit: capacity.limit,
      remaining: capacity.remaining,
      percentFilled: capacityPercentFilled(capacity),
    },
    unpaid: unpaidItems,
    pendingSquads: pendingSquadItems,
    waitlistGrantsAvailable: grants !== null,
    waitlist: waitlist.map((w: any) => ({
      id: w.id,
      name: w.name,
      email: w.email,
      phone: w.phone,
      squadDetails: w.squad_details,
      status: w.status,
      notifiedAt: w.notified_at,
      ...(grantByWaitlist.has(w.id) && { registrationGrant: grantByWaitlist.get(w.id) }),
      createdAt: w.created_at,
    })),
    feedbackSummary,
  });
});

adminRegistrationFollowUpRouter.post('/waitlist/:id/grant-registration', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  if (actor?.role !== 'super_admin' || actor.id === 'system_admin' || actor.impersonation) {
    return c.json({ success: false, error: 'Only a signed-in Super Admin can grant registration.' }, 403);
  }
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid waitlist entry.' }, 400);
  try {
    await new DatabaseService(c.env).grantWaitlistCaptain(c.env.EDITION_SLUG || '2026', id.data, actor.id);
    return c.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (/^(The waitlisted captain|This captain already|Registration is outside)/.test(message)) {
      return c.json({ success: false, error: message }, 409);
    }
    return c.json({ success: false, error: 'Could not grant waitlist registration. Try again.' }, 503);
  }
});

const bulkAudience = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('all') }).strict(),
  z.object({ scope: z.literal('selected'), ids: z.array(z.uuid()).min(1).max(1000) }).strict(),
]);
const bulkEmail = z.object({
  requestId: z.uuid(),
  audience: bulkAudience,
  digest: z.string().regex(/^[a-f0-9]{32}$/).optional(),
}).strict();

adminRegistrationFollowUpRouter.post('/unpaid-registrations/pending-squad/bulk-email', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const input = bulkEmail.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Choose all pending accounts or select valid accounts first.' }, 400);
  const { requestId, audience, digest } = input.data;
  const subject = `Complete your ${EVENT_NAME} squad registration`;
  const message = `Your ${EVENT_NAME} account is ready, but it is not linked to an active squad. If you plan to participate, create a squad or join one with a team code. If you already joined a squad, you can ignore this email.

The ${EVENT_NAME} Team`;
  const link = `${(c.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')}/how-to-register`;
  try {
    const { data, error } = await broadcastDatabase(c.env).rpc('queue_pending_squad_follow_up', {
      p_id: requestId,
      p_edition: c.env.EDITION_SLUG || '2026',
      p_actor: c.get('user').id,
      p_ids: audience.scope === 'all' ? null : [...new Set(audience.ids)],
      p_digest: digest ?? null,
      p_title: subject,
      p_message: message,
      p_link: link,
    });
    if (error) throw error;
    if (data?.changed) return c.json({ success: false, error: 'Eligible recipients changed. Preview them again before sending.' }, 409);
    if (!Number.isInteger(data?.count) || data.count < 0 ||
      (digest ? data.queued !== true : typeof data.digest !== 'string' || !/^[a-f0-9]{32}$/.test(data.digest))) throw new Error('Invalid bulk email response');
    return c.json({ success: true, ...data, ...(digest ? {} : { subject, message, link }) });
  } catch {
    return c.json({ success: false, error: digest ? 'Could not confirm this email batch. Retry this confirmation to check the same request.' : 'Could not preview eligible recipients. Try again.' }, 503);
  }
});

/**
 * POST /api/admin/unpaid-registrations/pending-squad/:id/email
 * Send a squad-registration follow-up to a currently eligible participant account.
 */
adminRegistrationFollowUpRouter.post('/unpaid-registrations/pending-squad/:id/email', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const reminderService = new ReminderService(c.env);

  try {
    const account = (await db.getPendingSquadAccounts(editionSlug)).find((profile: any) => profile.id === c.req.param('id'));
    if (!account) return c.json({ success: false, error: 'This account is no longer in the pending squad follow-up list.' }, 404);

    const result = await reminderService.sendPendingSquadFollowUpEmail({
      accountId: account.id,
      email: account.email,
      name: account.full_name,
    });
    return c.json({
      success: result.success,
      message: result.success ? `Email sent to ${account.email}.` : undefined,
      error: result.error || undefined,
    }, result.success ? 200 : 502);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to send the registration follow-up email.' }, 500);
  }
});

/**
 * POST /api/admin/unpaid-registrations/:id/remind
 * Trigger immediate reminder email for an unpaid squad
 */
adminRegistrationFollowUpRouter.post('/unpaid-registrations/:id/remind', async (c) => {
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
adminRegistrationFollowUpRouter.post('/waitlist/notify', async (c) => {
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
adminRegistrationFollowUpRouter.post('/reminders/process', async (c) => {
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
adminRegistrationFollowUpRouter.post('/reminders/include-existing', async (c) => {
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
