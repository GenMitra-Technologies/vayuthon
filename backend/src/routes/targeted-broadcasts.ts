import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.ts';
import { broadcastDatabase, processBroadcastEmails } from '../services/targeted-broadcasts.ts';
import { APP_ROLES } from '../types/index.ts';

type Bindings = { Bindings: Record<string, string> };
export const adminBroadcastRouter = new Hono<Bindings>();
export const broadcastFeedRouter = new Hono<Bindings>();

const audienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('confirmed'), members: z.enum(['captains', 'all']) }),
  z.object({ kind: z.literal('selected'), members: z.enum(['captains', 'all']), squadIds: z.array(z.uuid().transform(id => id.toLowerCase())).min(1).max(500) }),
  z.object({ kind: z.literal('roles'), roles: z.array(z.enum(APP_ROLES)).min(1).max(APP_ROLES.length) }),
]);
const previewSchema = z.object({ audience: audienceSchema, sendEmail: z.boolean() });
const publishSchema = previewSchema.extend({
  id: z.uuid(),
  title: z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/),
  message: z.string().trim().min(1).max(3000),
  link: z.url({ protocol: /^https?$/, normalize: true }).max(2048).optional(),
  counts: z.object({ dashboard: z.number().int().nonnegative(), email: z.number().int().nonnegative() }),
}).refine(({ counts }) => counts.dashboard + counts.email > 0);

for (const router of [adminBroadcastRouter, broadcastFeedRouter]) {
  router.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  router.onError((error, c) => {
    const code = 'code' in error ? error.code : null;
    if (code === 'PGRST202' || code === 'PGRST205' || code === '42883' || code === '42P01') {
      return c.json({ error: 'Apply the targeted broadcasts database migration and refresh.' }, 503);
    }
    console.error('[Broadcasts]', error);
    return c.json({ error: 'Broadcasts are temporarily unavailable.' }, 503);
  });
}

adminBroadcastRouter.get('/', async (c) => {
  const { data, error } = await broadcastDatabase(c.env).rpc('targeted_broadcast_history', { p_edition: c.env.EDITION_SLUG || '2026' });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return c.json({ broadcasts: data, roles: APP_ROLES });
});

adminBroadcastRouter.get('/squads', async (c) => {
  const search = (c.req.query('search') || '').trim().replace(/[%_\\]/g, '').slice(0, 120);
  const { data, error } = await broadcastDatabase(c.env).from('teams').select('id, team_name')
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').neq('status', 'cancelled')
    .ilike('team_name', `%${search}%`).order('team_name').limit(50);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return c.json({ squads: data });
});

adminBroadcastRouter.post('/preview', async (c) => {
  const input = previewSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'Choose a valid broadcast audience.' }, 400);
  const { data, error } = await broadcastDatabase(c.env).rpc('publish_targeted_broadcast', {
    p_id: crypto.randomUUID(), p_edition: c.env.EDITION_SLUG || '2026', p_actor: c.get('user').id,
    p_audience: input.data.audience, p_send_email: input.data.sendEmail,
    p_expected_dashboard: 0, p_expected_email: 0,
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return c.json(data);
});

adminBroadcastRouter.post('/', async (c) => {
  const input = publishSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'Enter a title, message and valid audience preview. Links must use HTTP or HTTPS.' }, 400);
  const { id, audience, sendEmail, title, message, link, counts } = input.data;
  const { data, error } = await broadcastDatabase(c.env).rpc('publish_targeted_broadcast', {
    p_id: id, p_edition: c.env.EDITION_SLUG || '2026', p_actor: c.get('user').id,
    p_audience: audience, p_send_email: sendEmail, p_title: title, p_message: message, p_link: link,
    p_expected_dashboard: counts.dashboard, p_expected_email: counts.email,
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  if (data.changed) return c.json({ error: 'Recipient counts changed. Preview the audience again.' }, 409);
  return c.json(data, 201);
});

adminBroadcastRouter.post('/send-batch', async (c) => {
  await processBroadcastEmails(c.env);
  return c.json({ success: true });
});

adminBroadcastRouter.post('/:id/retry', async (c) => {
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!id.success) return c.json({ error: 'Invalid broadcast.' }, 400);
  const db = broadcastDatabase(c.env);
  const { data, error } = await db.from('targeted_broadcasts').select('id').eq('id', id.data)
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').maybeSingle();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  if (!data) return c.json({ error: 'Broadcast not found.' }, 404);
  const { error: retryError } = await db.from('targeted_broadcast_email')
    .update({ status: 'pending', claimed_at: null }).eq('broadcast_id', id.data).eq('status', 'failed');
  if (retryError) throw Object.assign(new Error(retryError.message), { code: retryError.code });
  return c.json({ success: true });
});

broadcastFeedRouter.get('/', requireAuth(), async (c) => {
  const { data, error } = await broadcastDatabase(c.env).from('targeted_broadcast_dashboard')
    .select('targeted_broadcasts!inner(id,title,message,link,published_at)')
    .eq('profile_id', c.get('user').id)
    .eq('targeted_broadcasts.edition_slug', c.env.EDITION_SLUG || '2026')
    .order('targeted_broadcasts(published_at)', { ascending: false }).limit(50);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return c.json({ announcements: data.map(row => row.targeted_broadcasts) });
});
