import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

export const adminAccommodationRouter = new Hono<{ Bindings: Record<string, string> }>();

adminAccommodationRouter.get('/accommodation', async (c) => {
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
