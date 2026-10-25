import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { CommunityVoteSchema } from '../types/index.ts';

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

/**
 * GET /api/content/showcase
 * Public project expo gallery
 */
contentRouter.get('/showcase', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const squads = await db.getShowcaseSquads(editionSlug);
    return c.json({ success: true, squads });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/content/showcase/vote
 * Community choice voting (anti-sybil via participant token or visitor ID)
 */
contentRouter.post('/showcase/vote', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = CommunityVoteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const result = await db.castCommunityVote(
      editionSlug,
      parsed.data.voterToken,
      parsed.data.squadId
    );

    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/content/verify/:id
 * Public verification endpoint for digital credentials
 */
contentRouter.get('/verify/:id', async (c) => {
  const certId = c.req.param('id').trim();
  const db = new DatabaseService(c.env);

  try {
    const cred = await db.getVerifiableCredentialById(certId);
    if (!cred) {
      return c.json({ success: false, error: 'Credential not found or invalid.' }, 404);
    }
    return c.json({ success: true, credential: cred });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/content/redemptions/items
 * Configured meal and swag redemption catalog
 */
contentRouter.get('/redemptions/items', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const items = await db.getRedemptionItems(editionSlug);
    return c.json({ success: true, items });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});



