import { Hono } from 'hono';
import { z } from 'zod';
import { DatabaseService } from '../services/supabase.ts';
import { ReminderService } from '../services/reminder-service.ts';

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
    });

    const reminder = new ReminderService(c.env);
    try {
      const emailRes = await reminder.sendAmbassadorApplicationAck({
        email: record.email,
        name: record.name,
        type: record.type,
      });
      if (emailRes.success) {
        await db.updateAmbassadorEmailStatus(record.id, 'sent').catch(() => {});
      } else {
        await db.updateAmbassadorEmailStatus(record.id, 'failed', emailRes.error).catch(() => {});
      }
    } catch (emailErr: any) {
      await db.updateAmbassadorEmailStatus(record.id, 'failed', emailErr.message).catch(() => {});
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
    return c.json({
      success: true,
      ...leaderboard,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

