import { requireAuth } from '../middleware/auth.ts';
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
  benefit_claim_url: sponsor.offer_is_approved === true ? sponsor.benefit_claim_url : null,
});

/**
 * GET /api/content/config
 * Public event operational status and general configuration
 */
contentRouter.get('/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const cfg = await db.getEventConfig(editionSlug);
  return c.json({ success: true, config: {
    edition_slug: cfg.edition_slug || editionSlug,
    status: cfg.status,
    current_phase: cfg.current_phase,
    event_date: cfg.event_date,
    venue_name: cfg.venue_name,
    venue_address: cfg.venue_address,
    venue_zone: cfg.venue_zone,
    live_stream_status: cfg.live_stream_status,
    live_stream_url: cfg.live_stream_url,
    live_stream_title: cfg.live_stream_title,
  } });
});

/**
 * GET /api/content/network-config
 * Private campus network details for paid builders and assigned event staff.
 */
contentRouter.get('/network-config', requireAuth(), async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const staffRoles = ['judge', 'mentor', 'volunteer', 'onboarder', 'coordinator', 'helpdesk', 'admin', 'super_admin'];
  let isAuthorizedStaff = staffRoles.includes(user.role);
  if (!isAuthorizedStaff) {
    try {
      const grants = await db.getRoleGrants(user.id);
      isAuthorizedStaff = grants.some((role) => staffRoles.includes(role));
    } catch {
      // Primary staff roles remain available if the optional grants table is not installed.
    }
  }

  if (!isAuthorizedStaff) {
    if (!['captain', 'participant'].includes(user.role)) {
      return c.json({ success: false, error: 'Campus network details are available to registered participants and event staff.' }, 403);
    }
    const team = await db.getTeamForUser(user.id, user.email, 'id,status');
    if (!team || !['confirmed', 'checked_in'].includes(team.status)) {
      return c.json({ success: false, error: 'Campus network details are available after squad payment is confirmed.' }, 403);
    }
  }

  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  c.header('Cache-Control', 'private, no-store');
  return c.json({ success: true, network: {
    ssid: config.wifi_ssid || 'Chalapathi-Vayuthon-5G',
    password: config.wifi_password || 'innovate@vayu2026',
    zone: config.venue_zone || 'Innovation Hall & Ground Floor Labs',
  } });
});

/**
 * GET /api/content/schedule
 * Public list of active schedule milestones
 */
contentRouter.get('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const strict = c.req.query('live') === '1';
  if (strict) c.header('Cache-Control', 'no-store');
  try {
    const items = await db.getSchedule(editionSlug, false, { strict });
    return c.json({ success: true, schedule: items });
  } catch {
    return c.json({ success: false, error: 'Live schedule is temporarily unavailable.' }, 503);
  }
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

contentRouter.get('/dashboard-announcements', requireAuth(), async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const audiences = ['all'];
  const { role } = c.get('user');
  if (role === 'captain') audiences.push('captains');
  if (role === 'judge') audiences.push('judges');
  const db = new DatabaseService(c.env);
  const announcements = await db.getAnnouncements(c.env.EDITION_SLUG || '2026', false, audiences);
  return c.json({
    success: true,
    announcements: announcements.map(announcement => ({
      ...announcement,
      title: announcement.title || (announcement.type === 'modal_alert' ? 'Event alert' : 'Event announcement'),
      priority: announcement.priority || (announcement.severity === 'urgent' ? 'urgent' : 'normal'),
    })),
  });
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
  try {
    const results = await db.getPublicOfficialResults(editionSlug);
    return c.json(results);
  } catch {
    c.header('Cache-Control', 'no-store');
    return c.json({ success: false, error: 'Official results are temporarily unavailable. Please try again.' }, 503);
  }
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
  c.header('Cache-Control', 'no-store');
  const certId = c.req.param('id').trim();
  const db = new DatabaseService(c.env);

  try {
    const cred = await db.getVerifiableCredentialById(certId, c.req.query('design') === '1');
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
    const items = await db.getRedemptionItems(editionSlug, { strict: true });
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

    // The projector needs the queue, not community vote counts.
    const allTeams = await db.getShowcaseSquads(editionSlug, { includeVotes: false });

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
  } catch {
    c.header('Cache-Control', 'no-store');
    return c.json({ success: false, error: 'The live stage is temporarily unavailable. Please try again.' }, 503);
  }
});

/**
 * GET /api/content/credibility
 * Public credibility content (Host university, invitation letter, safety notes, verified contacts)
 */
contentRouter.get('/credibility', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const content = await db.getCredibilityContent();
    return c.json({ success: true, credibility: content });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/content/awards
 * Public published awards and recognized partner institutions
 */
contentRouter.get('/awards', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const categories = await db.getAwardCategories();
    const awards = await db.getAwards(true); // published only

    return c.json({
      success: true,
      categories: categories.filter((cat: any) => cat.active),
      publishedAwards: awards,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/content/circular-kit
 * Default circular and poster message pack templates
 */
contentRouter.get('/circular-kit', async (c) => {
  return c.json({
    success: true,
    eventName: 'VAYUTHON 2026',
    dates: '19–20 December 2026',
    venue: 'Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016, Andhra Pradesh',
    venueName: 'Chalapathi University (Venue Only)',
    organizer: 'GenMitra Innovations LLP',
    helplinePhone: '+91 7399994699',
    helplineEmail: 'vayuthon@genmitra.com',
    circularTemplate: `OFFICIAL INSTITUTIONAL CIRCULAR // DEPT. OF STUDENT WELFARE & INNOVATION
Subject: Participation in VAYUTHON 2026 (State-Level 24-Hour Open Innovation Hackathon)

This is to notify all faculty, HODs, and student innovators of {{college_name}} that our institution is recognized as a Partner College for VAYUTHON 2026, organized by GenMitra Innovations LLP at Chalapathi University (Venue) on 19–20 December 2026.

All undergraduate and postgraduate engineering squads (1 to 5 members, software/hardware/hybrid) are encouraged to register and represent {{college_name}}. 

On-Duty (OD) sanction is granted for verified participants during travel and hackathon days.

For squad registration and partner college guidelines, contact our Institution SPOC:
SPOC: {{coordinator_name}} ({{coordinator_email}} / {{coordinator_phone}})

Approved:
{{principal_name}}, {{principal_designation}}
{{college_name}}`,
    odNoteTemplate: `ON-DUTY (OD) ATTENDANCE REQUISITION NOTE
To,
The Head of the Department / Principal,
{{college_name}}

Respected Sir/Madam,
The following student squad members from {{college_name}} have registered as official participants in VAYUTHON 2026 on 19-20 December 2026 at Chalapathi University. We request academic On-Duty (OD) attendance credit for the event duration and travel days.

Squad Name: [TEAM NAME]
Problem Title: [PROJECT TITLE]
Dates: 19th & 20th December 2026

Forwarded & Verified:
{{coordinator_name}}, Institution SPOC`,
    messagePack: {
      whatsAppText: `🚀 *Exciting Opportunity for Student Builders of {{college_name}}!* 🚀\n\nOur college is an official Partner College for *VAYUTHON 2026* — India’s 24-hour Open Innovation Hackathon on 19–20 December 2026 at Chalapathi University!\n\n💡 10 Themes (MedTech, Robotics & Drones, AI, Green Energy, Autonomous Systems & more)\n🏆 Spot Cheques, Paid Internships & Grand Trophies\n📜 OD Attendance sanctioned for all participants!\n\n👉 Register under {{college_name}} today:\nhttps://vayuthon.genmitra.com/register\n\nInstitution SPOC: {{coordinator_name}}`,
      noticeBoardText: `INSTITUTIONAL NOTICE BOARD // VAYUTHON 2026 HACKATHON\nAll student developers, engineers, and roboticists are invited to represent {{college_name}} at VAYUTHON 2026 on 19-20 Dec at Chalapathi University. Cash rewards, spot cheques, and state recognition. Contact: {{coordinator_name}} / {{coordinator_phone}}.`,
    },
  });
});
