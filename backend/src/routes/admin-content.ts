import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminContentRouter = new Hono<{ Bindings: Record<string, string> }>();

const sponsorTiers = new Set(['title', 'platinum', 'diamond', 'gold', 'silver', 'associate', 'partner', 'technology', 'prize', 'hardware', 'knowledge', 'community']);

const cleanOptionalText = (value: unknown, maxLength: number) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error('Sponsor text fields must be strings.');
  const text = value.trim();
  if (text.length > maxLength) throw new Error(`Sponsor text is limited to ${maxLength} characters.`);
  return text || null;
};

const cleanOptionalUrl = (value: unknown, field: string, allowSiteAsset = false) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${field} must be a URL.`);
  const candidate = value.trim();
  if (allowSiteAsset && candidate.startsWith('/')) return candidate;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') throw new Error();
    return url.toString();
  } catch {
    throw new Error(`${field} must be a secure HTTPS URL${allowSiteAsset ? ' or a site asset path beginning with /' : ''}.`);
  }
};

const cleanOptionalTimestamp = (value: unknown, field: string) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) throw new Error(`${field} must be a valid date and time.`);
  return new Date(value).toISOString();
};

const sponsorPayload = (body: Record<string, unknown>, partial = false) => {
  const result: Record<string, unknown> = {};
  const assignText = (key: string, max: number) => {
    const value = cleanOptionalText(body[key], max);
    if (value !== undefined) result[key] = value;
  };
  const assignUrl = (key: string, label: string, allowSiteAsset = false) => {
    const value = cleanOptionalUrl(body[key], label, allowSiteAsset);
    if (value !== undefined) result[key] = value;
  };
  const assignBoolean = (key: string) => {
    if (body[key] !== undefined) {
      if (typeof body[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
      result[key] = body[key];
    }
  };

  if (!partial || body.name !== undefined) {
    const name = cleanOptionalText(body.name, 120);
    if (!name || name.length < 2) throw new Error('Sponsor name must contain at least two characters.');
    result.name = name;
  }
  if (!partial || body.tier !== undefined) {
    if (typeof body.tier !== 'string' || !sponsorTiers.has(body.tier)) throw new Error('Select a valid sponsorship tier.');
    result.tier = body.tier;
  }
  // category, subtitle, and featured_message are NOT NULL in the database with defaults.
  // When an empty input or null is provided, they must be normalized to safe string defaults
  // rather than null to satisfy the PostgreSQL NOT NULL constraints.
  const category = cleanOptionalText(body.category, 80);
  if (category !== undefined) result.category = category ?? 'partner';

  const subtitle = cleanOptionalText(body.subtitle, 280);
  if (subtitle !== undefined) result.subtitle = subtitle ?? '';

  const featuredMessage = cleanOptionalText(body.featured_message, 320);
  if (featuredMessage !== undefined) result.featured_message = featuredMessage ?? '';
  assignText('offer_label', 60);
  assignText('offer_description', 500);
  assignText('offer_instructions', 700);
  assignUrl('logo_url', 'Logo URL', true);
  assignUrl('banner_url', 'Banner artwork URL', true);
  assignUrl('website_url', 'Official website URL');
  assignUrl('offer_url', 'Offer URL');
  assignUrl('benefit_claim_url', 'Benefit claim URL');
  ['is_active', 'is_confirmed', 'is_approved', 'is_featured', 'offer_is_approved'].forEach(assignBoolean);
  if (body.display_order !== undefined) {
    // SECURITY FIX: Validate number is finite before checking integer
    const order = Number(body.display_order);
    if (!Number.isFinite(order)) throw new Error('Display priority must be a valid number.');
    if (!Number.isInteger(order) || order < 0 || order > 100000) throw new Error('Display priority must be a whole number between 0 and 100000.');
    result.display_order = order;
  }
  const from = cleanOptionalTimestamp(body.published_from, 'Publication start');
  const until = cleanOptionalTimestamp(body.published_until, 'Publication end');
  if (from !== undefined) result.published_from = from;
  if (until !== undefined) result.published_until = until;
  const effectiveFrom = from === undefined ? null : from;
  const effectiveUntil = until === undefined ? null : until;
  if (effectiveFrom && effectiveUntil && new Date(effectiveUntil).getTime() <= new Date(effectiveFrom).getTime()) {
    throw new Error('Publication end must be after the publication start.');
  }
  return result;
};

// ============================================================================
// ADMIN SCHEDULE ENDPOINTS
// ============================================================================

adminContentRouter.get('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const items = await db.getSchedule(editionSlug, true);
  return c.json({ success: true, schedule: items });
});

adminContentRouter.post('/schedule', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const item = await db.createScheduleItem(editionSlug, body);
  return c.json({ success: true, item }, 201);
});

const handleUpdateSchedule = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateScheduleItem(id, body);
  return c.json({ success: true, item: updated });
};
adminContentRouter.put('/schedule/:id', handleUpdateSchedule);
adminContentRouter.patch('/schedule/:id', handleUpdateSchedule);

adminContentRouter.delete('/schedule/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteScheduleItem(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN PRIZES ENDPOINTS
// ============================================================================

adminContentRouter.get('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const prizes = await db.getPrizes(editionSlug, true);
  return c.json({ success: true, prizes });
});

adminContentRouter.post('/prizes', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const prize = await db.createPrize(editionSlug, body);
  return c.json({ success: true, prize }, 201);
});

const handleUpdatePrize = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updatePrize(id, body);
  return c.json({ success: true, prize: updated });
};
adminContentRouter.put('/prizes/:id', handleUpdatePrize);
adminContentRouter.patch('/prizes/:id', handleUpdatePrize);

adminContentRouter.delete('/prizes/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deletePrize(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN SPONSORS ENDPOINTS
// ============================================================================

adminContentRouter.get('/sponsors', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const sponsors = await db.getSponsors(editionSlug, true);
  return c.json({ success: true, sponsors });
});

adminContentRouter.get('/sponsor-inquiries', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const inquiries = await db.getPublicInquiries(editionSlug, 'sponsorship');
  return c.json({ success: true, inquiries });
});

adminContentRouter.post('/sponsors', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  let body: Record<string, unknown>;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed sponsor payload.' }, 400); }
  const db = new DatabaseService(c.env);
  try {
    const sponsor = await db.createSponsor(editionSlug, sponsorPayload(body));
    return c.json({ success: true, sponsor }, 201);
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to create sponsor.' }, 400);
  }
});

const handleUpdateSponsor = async (c: any) => {
  const id = c.req.param('id');
  let body: Record<string, unknown>;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed sponsor payload.' }, 400); }
  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateSponsor(id, sponsorPayload(body, true));
    return c.json({ success: true, sponsor: updated });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to update sponsor.' }, 400);
  }
};
adminContentRouter.put('/sponsors/:id', handleUpdateSponsor);
adminContentRouter.patch('/sponsors/:id', handleUpdateSponsor);

adminContentRouter.delete('/sponsors/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteSponsor(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN RULES & GUIDELINES ENDPOINTS
// ============================================================================

adminContentRouter.get('/rules', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const rules = await db.getRules(editionSlug, true);
  return c.json({ success: true, rules });
});

adminContentRouter.post('/rules', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const rule = await db.createRule(editionSlug, body);
  return c.json({ success: true, rule }, 201);
});

const handleUpdateRule = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateRule(id, body);
  return c.json({ success: true, rule: updated });
};
adminContentRouter.put('/rules/:id', handleUpdateRule);
adminContentRouter.patch('/rules/:id', handleUpdateRule);

adminContentRouter.delete('/rules/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteRule(id);
  return c.json({ success: deleted });
});

// ============================================================================
// ADMIN ANNOUNCEMENTS ENDPOINTS
// ============================================================================

adminContentRouter.get('/announcements', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const announcements = await db.getAnnouncements(editionSlug, true);
  return c.json({ success: true, announcements });
});

adminContentRouter.post('/announcements', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const announcement = await db.createAnnouncement(editionSlug, body);
  return c.json({ success: true, announcement }, 201);
});

const handleUpdateAnnouncement = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const db = new DatabaseService(c.env);
  const updated = await db.updateAnnouncement(id, body);
  return c.json({ success: true, announcement: updated });
};
adminContentRouter.put('/announcements/:id', handleUpdateAnnouncement);
adminContentRouter.patch('/announcements/:id', handleUpdateAnnouncement);

adminContentRouter.delete('/announcements/:id', async (c) => {
  const id = c.req.param('id');
  const db = new DatabaseService(c.env);
  const deleted = await db.deleteAnnouncement(id);
  if (!deleted) return c.json({ success: false, error: 'Announcement not found.' }, 404);
  return c.json({ success: true });
});
