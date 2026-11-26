import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { z } from 'zod/v4';
import { badgeDeskRoles, badgeLayoutError, badgeImageSourcePattern, badgeTokenPrefix, canManageBadgeAssignments, maxBadgeBackgroundSourceLength, maxBadgeLogos, maxBadgeLogoSourceLength, maxBadgeTextLayers } from '../../../shared/event-badges.ts';

import { requireAuth } from '../middleware/auth.ts';

const uuid = z.string().uuid();
const serial = z.number().int().positive().max(2147483647);
const mm = (min: number, max: number) => z.number().finite().min(min).max(max);
const color = z.string().regex(/^#[a-f\d]{6}$/i);
const position = z.object({ x: mm(0, 100), y: mm(0, 100), size: mm(2, 20) });
const layer = position.extend({
  text: z.string().trim().min(1).max(300),
  font: z.enum(['Georgia', 'Arial', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New']).optional(),
  color: color.optional(), align: z.enum(['start', 'middle', 'end']).optional(),
  width: mm(3, 300).optional(), height: mm(3, 300).optional(), rotation: mm(-180, 180).optional(),
  letterSpacing: mm(-2, 10).optional(), lineHeight: mm(2, 30).optional(), opacity: mm(0, 1).optional(),
  bold: z.boolean().optional(), italic: z.boolean().optional(), autoFit: z.boolean().optional(), hidden: z.boolean().optional(),
});
const background = z.object({
  source: z.string().max(maxBadgeBackgroundSourceLength).regex(badgeImageSourcePattern),
  mode: z.enum(['template', 'overlay']),
  x: mm(0, 100), y: mm(0, 100), width: mm(1, 100), height: mm(1, 100), opacity: mm(0, 1),
});
const layout = z.object({
  width: mm(35, 300), height: mm(35, 300),
  paperWidth: mm(35, 600), paperHeight: mm(35, 600),
  margin: mm(0, 50), gap: mm(0, 30), cropMarks: z.boolean(),
  lanyardClearance: z.union([z.literal(10), z.literal(12), z.literal(15)]).optional(),
  ink: color, accent: color, background: color,
  bleed: z.boolean().optional(), frame: color.optional(), themeId: z.string().max(50).optional(),
  qrStyle: z.object({ ink: color, paper: color, caption: z.boolean() }).optional(),
  textLayers: z.array(layer.extend({ id: uuid, side: z.enum(['front', 'back']) })).max(maxBadgeTextLayers)
    .refine(layers => new Set(layers.map(layer => layer.id)).size === layers.length, 'Text layer IDs must be unique.').optional(),
  layerOrder: z.array(z.enum(['title', 'name', 'team', 'affiliation'])).length(4)
    .refine(order => new Set(order).size === order.length, 'Each built-in layer must appear once.').optional(),
  artwork: z.object({ front: background.optional(), back: background.optional() }).optional(),
  flip: z.enum(['long-edge', 'short-edge']).optional(),
  back: z.object({ text: z.string().max(300), ink: color, accent: color, background: color }).optional(),
  logos: z.array(z.object({
    kind: z.enum(['event', 'sponsor', 'signature']), opacity: mm(0, 1).optional(), side: z.enum(['front', 'back']),
    name: z.string().trim().min(1).max(80),
    source: z.string().max(maxBadgeLogoSourceLength).regex(badgeImageSourcePattern),
    x: mm(0, 100), y: mm(0, 100), width: mm(3, 300), height: mm(3, 300),
  })).max(maxBadgeLogos).optional(),
  layers: z.object({
    title: layer, name: layer, team: layer, affiliation: layer,
    qr: position.extend({ size: mm(18, 80), text: z.literal('') }),
  }),
}).superRefine((value, ctx) => {
  const error = badgeLayoutError(value);
  if (error) ctx.addIssue({ code: 'custom', message: error });
});
const batchInput = z.object({ id: uuid, name: z.string().trim().min(1).max(100), quantity: z.number().int().min(1).max(500), layout });
const versionInput = z.object({ id: uuid, name: z.string().trim().min(1).max(100), layout });
const expected = uuid.nullable();
const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('assign'), expected, participant: uuid }),
  z.object({ action: z.literal('replace'), expected: uuid, replacement: z.string().trim().min(1).max(64) }),
  z.object({ action: z.literal('void'), expected }),
]);

function badgeFilter(value: string) {
  const printed = /^VAY-(\d+)$/i.exec(value);
  if (printed) {
    const result = serial.safeParse(Number(printed[1]));
    return result.success ? { column: 'serial', value: result.data } : null;
  }
  const token = value.startsWith(badgeTokenPrefix) && uuid.safeParse(value.slice(badgeTokenPrefix.length));
  return token && token.success ? { column: 'token', value: token.data } : null;
}

function database(env: Record<string, string>) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

const batchSummary = 'id,name,quantity,created_at,flip:layout->>flip';
export const adminBadgesRouter = new Hono<{ Bindings: Record<string, string> }>();

const badgeDeskRouter = new Hono<{ Bindings: Record<string, string> }>();
export const staffBadgeRouter = new Hono<{ Bindings: Record<string, string> }>();
staffBadgeRouter.use('*', requireAuth([...badgeDeskRoles], { allowStaffGrants: true }));

for (const router of [adminBadgesRouter, staffBadgeRouter]) {
  router.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) {
      return c.json({ success: false, error: 'Badge storage is unavailable.' }, 503);
    }
    await next();
  });
}

adminBadgesRouter.get('/', async (c) => {
  const edition = c.env.EDITION_SLUG || '2026';
  const db = database(c.env);
  const [design, batches] = await Promise.all([
    db.from('event_badge_designs').select('layout').eq('edition_slug', edition).maybeSingle(),
    db.from('event_badge_batches').select(batchSummary).eq('edition_slug', edition).order('created_at', { ascending: false }),
  ]);
  if (design.error || batches.error) return c.json({ success: false, error: 'Could not load badge designs and batches.' }, 500);
  return c.json({ success: true, layout: design.data?.layout ?? null, batches: batches.data });
});

adminBadgesRouter.put('/design', async (c) => {
  const input = layout.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: input.error.issues[0].message }, 400);
  const { error } = await database(c.env).from('event_badge_designs').upsert({
    edition_slug: c.env.EDITION_SLUG || '2026', layout: input.data,
  });
  if (error) return c.json({ success: false, error: 'Could not save badge design.' }, 500);
  return c.json({ success: true });
});

const versionSummary = 'id,name,created_at,revision';
const versionUpdate = z.object({ revision: z.number().int().min(1).max(2147483646), layout });

adminBadgesRouter.get('/design-versions', async (c) => {
  const { data, error } = await database(c.env).from('event_badge_design_versions').select(versionSummary)
    .eq('edition_slug', c.env.EDITION_SLUG || '2026')
    .order('created_at', { ascending: false }).order('id', { ascending: false });
  if (error) return c.json({ success: false, error: 'Could not load saved designs.' }, 500);
  return c.json({ success: true, versions: data });
});

adminBadgesRouter.post('/design-versions', async (c) => {
  const input = versionInput.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: input.error.issues[0].message }, 400);
  const { id, name, layout } = input.data;
  const edition = c.env.EDITION_SLUG || '2026';
  const { data, error } = await database(c.env).rpc('create_event_badge_design_version', {
    p_id: id, p_edition: edition, p_name: name, p_layout: layout,
  }).single<{ id: string; name: string; created_at: string }>();
  if (error?.code === '23505') return c.json({ success: false, error: 'This design request ID belongs to a different version.' }, 409);
  if (error) return c.json({ success: false, error: 'Could not save the design version.' }, 500);
  return c.json({ success: true, version: { ...data, revision: 1 } }, 201);
});

adminBadgesRouter.get('/design-versions/:id', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid design version ID.' }, 400);
  const { data, error } = await database(c.env).from('event_badge_design_versions').select(`${versionSummary},layout`)
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq('id', id.data).maybeSingle();
  if (error) return c.json({ success: false, error: 'Could not load the saved design.' }, 500);
  if (!data) return c.json({ success: false, error: 'Design version not found.' }, 404);
  return c.json({ success: true, version: data });
});

adminBadgesRouter.put('/design-versions/:id', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid design version ID.' }, 400);
  const input = versionUpdate.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: input.error.issues[0].message }, 400);
  const { revision, layout } = input.data;
  const { data, error } = await database(c.env).from('event_badge_design_versions')
    .update({ layout, revision: revision + 1 })
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq('id', id.data).eq('revision', revision)
    .select(versionSummary).maybeSingle();
  if (error) return c.json({ success: false, error: 'Could not update the saved design.' }, 500);
  if (!data) return c.json({
    success: false,
    error: 'This saved design has changed. Open it again from Saved designs or save your edits as a new version.',
  }, 409);
  return c.json({ success: true, version: data });
});

adminBadgesRouter.post('/batches', async (c) => {
  const input = batchInput.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: input.error.issues[0].message }, 400);
  const { id, name, quantity, layout } = input.data;
  const { error } = await database(c.env).rpc('create_event_badge_batch', {
    p_id: id, p_edition: c.env.EDITION_SLUG || '2026', p_name: name, p_quantity: quantity, p_layout: layout,
  });
  if (error?.code === '23505') return c.json({ success: false, error: 'This batch request already exists with different settings.' }, 409);
  if (error) return c.json({ success: false, error: 'Could not generate the batch.' }, 500);
  return c.json({ success: true });
});

adminBadgesRouter.get('/batches/:id', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid batch ID.' }, 400);
  const edition = c.env.EDITION_SLUG || '2026';
  const db = database(c.env);
  const [batch, cards] = await Promise.all([
    db.from('event_badge_batches').select(`${batchSummary},layout`).eq('edition_slug', edition).eq('id', id.data).maybeSingle(),
    db.from('event_badges').select('serial,token').eq('edition_slug', edition).eq('batch_id', id.data).order('serial'),
  ]);
  if (batch.error || cards.error) return c.json({ success: false, error: 'Could not load batch.' }, 500);
  if (!batch.data) return c.json({ success: false, error: 'Batch not found.' }, 404);
  if (cards.data.length !== batch.data.quantity) return c.json({ success: false, error: 'The full batch could not be loaded.' }, 500);
  return c.json({ success: true, batch: batch.data, cards: cards.data });
});

badgeDeskRouter.get('/participants', async (c) => {
  const term = z.string().trim().min(2).max(100).safeParse(c.req.query('q'));
  if (!term.success) return c.json({ success: false, error: 'Enter 2 to 100 characters to search.' }, 400);
  const { data, error } = await database(c.env).rpc('search_event_badge_participants', {
    p_edition: c.env.EDITION_SLUG || '2026', p_query: term.data,
  });
  if (error) return c.json({ success: false, error: 'Could not search participants.' }, 500);
  return c.json({ success: true, participants: data });
});

badgeDeskRouter.post('/lookup', async (c) => {
  const body = await c.req.json().catch(() => null);
  const filter = typeof body?.code === 'string' ? badgeFilter(body.code.trim()) : null;
  if (!filter) return c.json({ success: false, error: 'Unknown badge code. Scan a badge QR or enter its printed serial.' }, 404);
  const { data, error } = await database(c.env).from('event_badges')
    .select('serial,voided_at,participant:participants(id,name,is_captain,college,organization,team:teams(team_name))')
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq(filter.column, filter.value)
    .maybeSingle<{
      serial: number; voided_at: string | null;
      participant: { id: string; name: string; is_captain: boolean; college: string; organization: string | null; team: { team_name: string } };
    }>();
  if (error) return c.json({ success: false, error: 'Could not look up badge.' }, 500);
  if (!data) return c.json({ success: false, error: 'Unknown badge code for this event.' }, 404);
  const p = data.participant;
  return c.json({ success: true, badge: {
    serial: data.serial,
    status: data.voided_at ? 'voided' : p ? 'assigned' : 'unassigned',
    participant: p ? {
      id: p.id, name: p.name, team: p.team.team_name,
      role: p.is_captain ? 'Captain' : 'Team member', affiliation: p.organization || p.college,
    } : null,
  } });
});

badgeDeskRouter.post('/:serial/change', async (c) => {
  const current = serial.safeParse(Number(c.req.param('serial')));
  const input = change.safeParse(await c.req.json().catch(() => null));
  if (!current.success || !input.success) return c.json({ success: false, error: 'Invalid badge update.' }, 400);
  const action = input.data;
  if ((action.action !== 'assign' || action.expected !== null) && !canManageBadgeAssignments(c.get('role'))) {
    return c.json({ success: false, error: 'Badge corrections, replacements, and voiding require a coordinator or admin.' }, 403);
  }
  const edition = c.env.EDITION_SLUG || '2026';
  const db = database(c.env);
  let replacement: number | null = null;
  if (action.action === 'replace') {
    const filter = badgeFilter(action.replacement);
    if (!filter) return c.json({ success: false, error: 'Enter the replacement badge serial or QR token.' }, 400);
    const result = await db.from('event_badges').select('serial').eq('edition_slug', edition).eq(filter.column, filter.value).maybeSingle();
    if (result.error) return c.json({ success: false, error: 'Could not look up replacement badge.' }, 500);
    if (!result.data) return c.json({ success: false, error: 'Replacement badge not found.' }, 404);
    replacement = result.data.serial;
  }
  const { data, error } = await db.rpc('change_event_badge', {
    p_edition: edition, p_serial: current.data, p_expected: action.expected,
    p_participant: action.action === 'assign' ? action.participant : null,
    p_action: action.action, p_replacement: replacement,
  });
  if (error?.code === '23505') return c.json({ success: false, error: 'This participant already has an active badge.' }, 409);
  if (error) return c.json({ success: false, error: 'Could not update badge.' }, 500);
  if (!data) return c.json({ success: false, error: 'Badge or participant status changed. Scan the badge again and check that the replacement is unassigned.' }, 409);
  return c.json({ success: true, serial: replacement ?? current.data });
});

adminBadgesRouter.route('/', badgeDeskRouter);
staffBadgeRouter.route('/', badgeDeskRouter);
