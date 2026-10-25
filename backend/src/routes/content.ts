import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

export const contentRouter = new Hono<{ Bindings: Record<string, string> }>();

const publicSponsor = (sponsor: Record<string, unknown>) => ({
  id: sponsor.id,
  name: sponsor.name,
  tier: sponsor.tier,
  category: sponsor.category,
  subtitle: sponsor.subtitle,
  logo_url: sponsor.logo_url,
  website_url: sponsor.website_url,
  display_order: sponsor.display_order,
  is_featured: sponsor.is_featured,
  featured_message: sponsor.featured_message,
  banner_url: sponsor.banner_url,
  offer_url: sponsor.offer_is_approved === true ? sponsor.offer_url : null,
  offer_label: sponsor.offer_is_approved === true ? sponsor.offer_label : null,
  offer_description: sponsor.offer_is_approved === true ? sponsor.offer_description : null,
  offer_instructions: sponsor.offer_is_approved === true ? sponsor.offer_instructions : null,
});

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
  const items = await db.getSchedule(editionSlug, false);
  return c.json({ success: true, schedule: items });
});

/**
 * GET /api/content/prizes
 * Public list of active awards, podium cash, and spot cheques
 */
contentRouter.get('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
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
  const [sponsors, config] = await Promise.all([
    db.getSponsors(editionSlug, false),
    db.getEventConfig(editionSlug),
  ]);
  return c.json({
    success: true,
    sponsors: sponsors.map(publicSponsor),
    showPartnershipCategoriesWithSponsors: Boolean(config.show_partnership_categories_with_sponsors),
  });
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

/**
 * GET /api/content/results
 * Public sanitized official winners once results are published.
 * Exposes ONLY approved public winner, prize, and leaderboard fields.
 * Never leaks internal calibration diagnostics, private feedback, judge IDs, or participant emails.
 */
contentRouter.get('/results', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const results = await db.getPublicOfficialResults(editionSlug);
  return c.json(results);
});

