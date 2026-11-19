import { Hono } from 'hono';
import { z } from 'zod';
import { DatabaseService } from '../services/supabase.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { requireAuth } from '../middleware/auth.ts';

export const ambassadorsRouter = new Hono<{ Bindings: Record<string, string> }>();

const ApplyAmbassadorSchema = z.object({
  editionSlug: z.string().default('2026'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  phone: z.string().trim().min(10, 'Phone must be at least 10 digits').max(15),
  college: z.string().trim().max(200).optional().or(z.literal('')),
  year: z.string().trim().max(50).optional().or(z.literal('')),
  type: z.enum(['student_ambassador', 'influencer']),
  socialHandles: z.record(z.string()).default({}),
  audienceSize: z.string().trim().max(100).optional().or(z.literal('')),
  termsAccepted: z.literal(true, { errorMap: () => ({ message: 'You must accept the Contest Rules.' }) }),
  termsVersion: z.string().trim().min(1).max(40).default('2026-11-09-v1'),
});

/**
 * Public Ambassador Application Submission
 */
ambassadorsRouter.post('/apply', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = ApplyAmbassadorSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.flatten(),
      },
      400
    );
  }

  const input = parseResult.data;
  const db = new DatabaseService(c.env);

  try {
    const record = await db.createAmbassadorApplication({
      editionSlug: input.editionSlug,
      name: input.name,
      email: input.email,
      phone: input.phone,
      college: input.college || undefined,
      year: input.year || undefined,
      type: input.type,
      socialHandles: input.socialHandles,
      audienceSize: input.audienceSize || undefined,
      termsAccepted: input.termsAccepted,
      termsVersion: input.termsVersion,
    });

    const config = await db.getEventConfig(input.editionSlug).catch(() => null);
    if (config?.ambassador_application_ack_enabled !== false) {
      const reminder = new ReminderService(c.env);
      try {
        const emailRes = await reminder.sendAmbassadorApplicationAck({ email: record.email, name: record.name, type: record.type });
        if (emailRes.success) {
          await db.updateAmbassadorEmailStatus(record.id, 'sent').catch((err) => {
            console.error('Failed to update ambassador email status to sent:', err);
          });
        } else {
          await db.updateAmbassadorEmailStatus(record.id, 'failed', emailRes.error).catch((err) => {
            console.error('Failed to update ambassador email status to failed:', err);
          });
        }
      } catch (emailErr: any) {
        await db.updateAmbassadorEmailStatus(record.id, 'failed', emailErr.message).catch((err) => {
          console.error('Failed to update ambassador email status after error:', err);
        });
      }
    }

    return c.json(
      {
        success: true,
        message: 'Ambassador application submitted successfully! Our team will review your application.',
        ambassadorId: record.id,
      },
      201
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 409);
  }
});

/**
 * Public Ambassador & Influencer Leaderboards (Top 10 per category)
 */
ambassadorsRouter.get('/leaderboard', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const leaderboard = await db.getAmbassadorLeaderboard(editionSlug);
    c.header('Cache-Control', 'public, max-age=60, s-maxage=300');
    const safeRows = (rows: any[]) => rows.slice(0, 10).map((row) => ({
      rank: row.rank,
      name: row.name,
      college: row.college || null,
      paidCount: row.paidCount,
      milestoneBadges: row.milestoneBadges || [],
    }));
    return c.json({
      success: true,
      finalized: Boolean(leaderboard.finalized),
      studentAmbassadors: safeRows(leaderboard.studentAmbassadors || []),
      influencers: safeRows(leaderboard.influencers || []),
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

ambassadorsRouter.get('/summary', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const leaderboard = await db.getAmbassadorLeaderboard(editionSlug);
    return c.json({ success: true, approvedAmbassadorCount: leaderboard.approvedAmbassadorCount, paidReferralCount: leaderboard.paidReferralCount, contestEndAt: leaderboard.contestEndAt, milestoneThresholds: leaderboard.milestoneThresholds });
  } catch {
    return c.json({ success: false, error: 'Summary unavailable' }, 500);
  }
});

ambassadorsRouter.get('/access-config', async (c) => {
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026').catch(() => null);
  c.header('Cache-Control', 'no-store');
  return c.json({ forgotPasswordEnabled: config?.ambassador_self_service_password_reset_enabled === true });
});

ambassadorsRouter.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ email: z.string().trim().email().max(150), password: z.string().min(1).max(100) }).safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: 'Invalid email or password.' }, 401);
  const db = new DatabaseService(c.env);
  try {
    const result = await db.signInUser(parsed.data);
    const ambassador = await db.getAmbassadorForAuthUser(result.user.id);
    if (!ambassador || ambassador.status !== 'approved') return c.json({ success: false, error: 'Invalid email or password.' }, 401);
    return c.json({ success: true, user: result.user, session: result.session });
  } catch {
    return c.json({ success: false, error: 'Invalid email or password.' }, 401);
  }
});

ambassadorsRouter.get('/me', requireAuth(), async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const dashboard = await db.getAmbassadorDashboardForAuthUser(c.get('user').id, editionSlug);
    if (!dashboard) return c.json({ success: false, error: 'Ambassador access not found.' }, 403);
    c.header('Cache-Control', 'no-store');
    return c.json({ success: true, dashboard });
  } catch {
    return c.json({ success: false, error: 'Ambassador access not found.' }, 403);
  }
});

ambassadorsRouter.post('/forgot-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ email: z.string().trim().email().max(150) }).safeParse(body);
  const generic = { success: true, message: 'If an approved ambassador account exists for that email, a password reset link will be sent.' };
  if (!parsed.success) return c.json(generic);
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const siteUrl = String(c.env.PUBLIC_SITE_URL || 'https://vayuthon.genmitra.com').replace(/\/+$/, '');
  const db = new DatabaseService(c.env);
  try {
    const config = await db.getEventConfig(editionSlug);
    if (config.ambassador_self_service_password_reset_enabled !== true) return c.json(generic);
    const allowed = await db.claimAmbassadorPasswordResetRequest(parsed.data.email);
    if (!allowed) return c.json(generic);
    await db.requestAmbassadorPasswordReset(parsed.data.email, `${siteUrl}/ambassadors/set-password`);
    return c.json(generic);
  } catch {
    return c.json(generic);
  }
});

