import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

export const referralsRouter = new Hono<{ Bindings: Record<string, string> }>();

referralsRouter.get('/top-squads', async (c) => {
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    return c.json({ success: true, ...await db.getTopReferringSquads(editionSlug) });
  } catch {
    return c.json({ success: false, error: 'Referral list unavailable' }, 500);
  }
});

/**
 * Validate a referral code (Public lookup)
 * Silently validates codes without disclosing sensitive PII
 */
referralsRouter.get('/validate/:code', async (c) => {
  const code = c.req.param('code');
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const resolved = await db.resolveReferralCode(code, undefined, undefined, editionSlug, { requireAvailableLookup: true });
    if (!resolved) {
      return c.json({
        success: true,
        valid: false,
      });
    }

    return c.json({
      success: true,
      valid: true,
      type: resolved.type,
      name: resolved.name,
    });
  } catch {
    return c.json({ success: false, error: 'Referral code lookup is temporarily unavailable.' }, 503);
  }
});

/**
 * Get squad referral stats
 */
referralsRouter.get('/squad/:teamId', async (c) => {
  const teamId = c.req.param('teamId');
  const editionSlug = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const stats = await db.getSquadReferralStats(teamId, editionSlug);
    return c.json({
      success: true,
      ...stats,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 404);
  }
});

