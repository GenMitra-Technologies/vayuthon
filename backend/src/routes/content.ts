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
 * POST /api/content/sponsor-inquiry
 * Persists prospective sponsor interest for administrator follow-up
 */
contentRouter.post('/sponsor-inquiry', async (c) => {
  try {
    const body = await c.req.json();
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const contactName = typeof body.contactName === 'string' ? body.contactName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const role = typeof body.role === 'string' ? body.role.trim() : '';
    const packageTier = typeof body.packageTier === 'string' ? body.packageTier.trim() : 'custom';
    const addOns = Array.isArray(body.addOns) ? body.addOns : [];
    const estimatedAmount = Number(body.estimatedAmount) || 0;
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!companyName || !contactName || !email || !phone) {
      return c.json({ success: false, error: 'Please provide company name, contact person, email, and phone number.' }, 400);
    }
    if (companyName.length > 160 || contactName.length > 120 || email.length > 254 || phone.length > 40 || role.length > 120 || packageTier.length > 80 || notes.length > 4_000) {
      return c.json({ success: false, error: 'One or more inquiry fields are too long.' }, 400);
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return c.json({ success: false, error: 'Please provide a valid email address.' }, 400);
    }

    const normalizedAddOns = addOns
      .filter((addOn: unknown): addOn is string => typeof addOn === 'string')
      .map((addOn: string) => addOn.trim())
      .filter(Boolean)
      .slice(0, 20);
    const message = [
      notes || 'No additional notes provided.',
      role ? `Contact role: ${role}` : null,
      `Requested tier: ${packageTier}`,
      `Add-ons: ${normalizedAddOns.join(', ') || 'None'}`,
      `Estimated amount: ₹${estimatedAmount}`,
    ].filter(Boolean).join('\n');
    const db = new DatabaseService(c.env);
    const inquiry = await db.createPublicInquiry({
      editionSlug: c.env.EDITION_SLUG || '2026',
      inquiryType: 'sponsorship',
      name: contactName,
      organization: companyName,
      email,
      phone,
      subject: `Sponsorship inquiry: ${packageTier}`,
      message,
      sponsorshipTier: packageTier,
    });

    console.log(`[SPONSOR INQUIRY] Recorded ${inquiry.id}`);

    return c.json({
      success: true,
      message: 'Thank you! Your sponsorship booking inquiry has been recorded. Our partnerships desk will share the official written agreement and proforma documentation with you.',
      inquiry: {
        companyName,
        contactName,
        packageTier,
        estimatedAmount,
        receivedAt: inquiry.created_at,
      },
    }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to submit inquiry' }, 500);
  }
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

/**
 * GET /api/content/stage
 * Live auditorium dais presentation state, active presenter, and queue for the big-screen projector
 */
contentRouter.get('/stage', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const config = await db.getEventConfig(editionSlug);
    const presentingTeamId = config.presenting_team_id || null;
    const isLive = Boolean(config.presentation_ranking_enabled);

    let presenting: any = null;
    let upcoming: any[] = [];

    // Get all confirmed squads
    const allTeams = await db.getShowcaseSquads(editionSlug).catch(() => []);

    if (presentingTeamId) {
      presenting = allTeams.find((t: any) => t.id === presentingTeamId) || null;
      upcoming = allTeams.filter((t: any) => t.id !== presentingTeamId).slice(0, 3);
    } else if (allTeams.length > 0) {
      upcoming = allTeams.slice(0, 3);
    }

    return c.json({
      success: true,
      edition: editionSlug,
      isLive,
      presenting: presenting ? {
        id: presenting.id,
        name: presenting.name,
        track: presenting.track || 'Open Innovation',
        tableNumber: presenting.table_number || 'Main Dais',
        summary: presenting.summary || 'Solution pitch and live prototype demonstration.',
        githubUrl: presenting.github_url || null,
        demoVideoUrl: presenting.demo_video_url || null,
      } : null,
      upcoming: upcoming.map((t: any) => ({
        id: t.id,
        name: t.name,
        track: t.track || 'Open Innovation',
        tableNumber: t.table_number || 'On Deck',
      })),
      timer: {
        pitchSeconds: 300, // 5 minutes
        qaSeconds: 120,    // 2 minutes Q&A
      },
      venue: {
        name: config.venue_name || 'Chalapathi University',
        hall: config.venue_zone || 'Main Auditorium',
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
