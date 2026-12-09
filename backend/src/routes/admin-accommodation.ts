import { Hono } from 'hono';
import { z } from 'zod';
import { accommodationRemarkMaxLength } from '../../../shared/accommodation.ts';
import { DatabaseService } from '../services/supabase.ts';

export const adminAccommodationRouter = new Hono<{ Bindings: Record<string, string> }>();
const remarkSchema = z.strictObject({
  remark: z.string().trim().min(1).max(accommodationRemarkMaxLength),
  expectedRevision: z.number().int().min(0).max(2147483646),
});

adminAccommodationRouter.get('/accommodation', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const db = new DatabaseService(c.env);
  try {
    const requests = await db.accommodation.list(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, requests });
  } catch (error) {
    console.error('[Accommodation] Admin list failed', error);
    return c.json({ success: false, error: 'Unable to load accommodation requests.' }, 500);
  }
});

adminAccommodationRouter.patch('/accommodation/:teamId', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const body = await c.req.json().catch(() => null);
  const { status, expectedStatus } = body ?? {};
  if ((status !== 'approved' && status !== 'on_hold') ||
    !['pending', 'approved', 'on_hold'].includes(expectedStatus) || status === expectedStatus) {
    return c.json({ success: false, error: 'Choose Approve or Put on hold.' }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    const request = await db.accommodation.review(
      c.env.EDITION_SLUG || '2026', c.req.param('teamId'), status, expectedStatus, c.get('user').id,
    );
    if (!request) {
      return c.json({ success: false, error: 'This request changed or is unavailable. Refresh the list.' }, 409);
    }
    return c.json({ success: true, request });
  } catch (error) {
    console.error('[Accommodation] Admin review failed', error);
    return c.json({ success: false, error: 'Unable to save the accommodation decision.' }, 500);
  }
});

adminAccommodationRouter.patch('/accommodation/:teamId/remark', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const teamId = z.uuid().safeParse(c.req.param('teamId'));
  if (!teamId.success) return c.json({ success: false, error: 'Accommodation request not found.' }, 404);
  const parsed = remarkSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ success: false, error: `Enter a remark of 1 to ${accommodationRemarkMaxLength} characters.` }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    const { remark, expectedRevision } = parsed.data;
    const request = await db.accommodation.saveCaptainRemark(c.env.EDITION_SLUG || '2026', teamId.data, remark, expectedRevision);
    if (!request) {
      return c.json({ success: false, error: 'This remark changed or the request is unavailable. Refresh the request before saving.' }, 409);
    }
    return c.json({ success: true, request });
  } catch {
    return c.json({ success: false, error: 'Unable to save the accommodation remark. Your draft is still here.' }, 500);
  }
});
