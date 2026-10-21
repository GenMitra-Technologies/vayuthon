import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

export const contentRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/content/config
 * Public event operational status and general configuration
 */
contentRouter.get('/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  return c.json({ success: true, config: cfg });
});

/**
 * GET /api/content/schedule
 * Public list of active schedule milestones
 */
contentRouter.get('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  if ((cfg.date_status || 'planned') !== 'confirmed' || (cfg.venue_status || 'proposed') !== 'confirmed') {
    return c.json({ success: true, schedule: [], draft: true });
  }
  const items = await db.getSchedule(editionSlug, false);
  return c.json({ success: true, schedule: items });
});

/**
 * GET /api/content/prizes
 * Public list of active awards. Funding-dependent claims remain suppressed
 * until prize_status is explicitly published.
 */
contentRouter.get('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  if ((cfg.prize_status || 'tba') !== 'published') {
    return c.json({
      success: true,
      prizes: [
        { category: 'podium', rank_or_title: '1st Place', cash_amount: 'Funding pending — amount TBA', perks: ['Overall placement under the common judging rubric'], icon_or_emoji: '🥇', is_spot_cheque: false, has_internship: false, is_active: true },
        { category: 'podium', rank_or_title: '2nd Place', cash_amount: 'Funding pending — amount TBA', perks: ['Overall placement under the common judging rubric'], icon_or_emoji: '🥈', is_spot_cheque: false, has_internship: false, is_active: true },
        { category: 'podium', rank_or_title: '3rd Place', cash_amount: 'Funding pending — amount TBA', perks: ['Overall placement under the common judging rubric'], icon_or_emoji: '🥉', is_spot_cheque: false, has_internship: false, is_active: true },
      ],
      fundingStatus: 'pending',
    });
  }
  const prizes = await db.getPrizes(editionSlug, false);
  return c.json({ success: true, prizes });
});

/**
 * GET /api/content/sponsors
 * Public list of active partner brands and sponsor tiers
 */
contentRouter.get('/sponsors', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const sponsors = (await db.getSponsors(editionSlug, false)).filter((s: any) => Boolean(s.logo_url));
  return c.json({ success: true, sponsors });
});

/**
 * GET /api/content/rules
 * Public list of active rulebook sections and guidelines
 */
contentRouter.get('/rules', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const rules = await db.getRules(editionSlug, false);
  return c.json({ success: true, rules });
});

/**
 * GET /api/content/announcements
 * Public list of active broadcast tickers and banner alerts
 */
contentRouter.get('/announcements', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const announcements = await db.getAnnouncements(editionSlug, false);
  return c.json({ success: true, announcements });
});
