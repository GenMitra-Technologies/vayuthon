import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminAttributionRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * Acquisition & Traffic Source Attribution Summary
 * GET /api/admin/attribution/summary
 */
adminAttributionRouter.get('/attribution/summary', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const editionSlug = c.req.query('editionSlug') || c.env.EDITION_SLUG || '2026';
    const summary = await db.getAttributionSummary(editionSlug);
    return c.json({ success: true, ...summary });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load attribution summary' }, 500);
  }
});
