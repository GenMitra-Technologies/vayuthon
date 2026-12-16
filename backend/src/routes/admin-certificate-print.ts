import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { z } from 'zod/v4';

export const adminCertificatePrintRouter = new Hono<{ Bindings: Record<string, string> }>();

const uuid = z.string().uuid();
const kind = z.enum(['participant', 'winner', 'special_award']);
const code = z.string().trim().toUpperCase().regex(/^VAY-P-[0-9A-F]{20}$/);
const selection = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9._-]+$/);
const batchSchema = z.object({
  id: uuid, name: z.string().trim().min(1).max(100), kind, quantity: z.number().int().min(1).max(100),
  designId: uuid.optional(),
}).strict();
const assignSchema = z.object({ code, credentialId: selection }).strict();
const batchSummary = 'id,name,kind,quantity,created_at';
const db = (env: Record<string, string>) => createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const edition = (env: Record<string, string>) => env.EDITION_SLUG || '2026';

adminCertificatePrintRouter.use('*', async (c,next) => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  if (!actor || actor.impersonation || !['admin', 'super_admin'].includes(actor.role)) {
    return c.json({ success: false, error: 'Use your administrator account to manage certificate print batches.' }, 403);
  }
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) {
    return c.json({ success: false, error: 'Certificate print storage is unavailable.' }, 503);
  }
  await next();
});

adminCertificatePrintRouter.get('/batches', async c => {
  const page = Math.min(200, Math.max(1, Number.parseInt(c.req.query('page') || '1', 10) || 1));
  const { data, error, count } = await db(c.env).from('certificate_print_batches').select(batchSummary, { count: 'exact' })
    .eq('edition_slug', edition(c.env)).order('created_at', { ascending: false }).order('id', { ascending: false })
    .range((page - 1) * 50, page * 50 - 1);
  if (error) return c.json({ success: false, error: 'Could not load print batches.' }, 503);
  return c.json({ success: true, batches: data, total: count });
});

adminCertificatePrintRouter.post('/batches', async c => {
  const input = batchSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Enter a batch name, certificate type and quantity between 1 and 100.' }, 400);
  const { id, name, kind, quantity, designId } = input.data;
  const { data, error } = await db(c.env).rpc('create_certificate_print_batch', {
    p_id: id, p_edition: edition(c.env), p_name: name, p_kind: kind, p_quantity: quantity,
    p_design_id: designId ?? null, p_actor: c.get('user').id,
  });
  if (error?.code === '23505') return c.json({ success: false, error: 'This request ID was used already. Reload your batches before retrying.' }, 409);
  if (error?.code === 'P0002') return c.json({ success: false, error: 'That saved design or edition is unavailable.' }, 404);
  if (error) return c.json({ success: false, error: 'Could not confirm batch creation. Retry with the same settings.' }, 503);
  return c.json({ success: true, batch: data }, 201);
});

adminCertificatePrintRouter.get('/batches/:id', async c => {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid print batch.' }, 400);
  const client = db(c.env);
  const { data: batch, error } = await client.from('certificate_print_batches')
    .select(`${batchSummary},edition_slug,template,template_is_variant`).eq('edition_slug', edition(c.env)).eq('id', id.data).maybeSingle();
  if (error) return c.json({ success: false, error: 'Could not load that print batch.' }, 503);
  if (!batch) return c.json({ success: false, error: 'Print batch not found.' }, 404);
  const cards = await client.from('certificate_print_cards').select('code,credential_id').eq('batch_id', id.data).order('ordinal');
  if (cards.error || cards.data.length !== batch.quantity) {
    return c.json({ success: false, error: 'Could not load the full print batch. No QR codes were changed.' }, 503);
  }
  return c.json({ success: true, batch, cards: cards.data });
});

adminCertificatePrintRouter.get('/eligible', async c => {
  const input = z.object({ kind, q: z.string().trim().min(2).max(100) }).safeParse({ kind: c.req.query('kind'), q: c.req.query('q') });
  if (!input.success) return c.json({ success: false, error: 'Enter at least two characters to find an issued certificate.' }, 400);
  const { data, error } = await db(c.env).rpc('search_print_certificate_recipients', {
    p_edition: edition(c.env), p_kind: input.data.kind, p_term: input.data.q,
  });
  if (error) return c.json({ success: false, error: 'Could not search issued certificates.' }, 503);
  return c.json({ success: true, recipients: data });
});

adminCertificatePrintRouter.post('/batches/:id/assign', async c => {
  const id = uuid.safeParse(c.req.param('id'));
  const input = assignSchema.safeParse(await c.req.json().catch(() => null));
  if (!id.success || !input.success) return c.json({ success: false, error: 'Select a valid printed code and issued certificate.' }, 400);
  const { data, error } = await db(c.env).rpc('assign_certificate_print_card', {
    p_edition: edition(c.env), p_batch: id.data, p_code: input.data.code, p_credential: input.data.credentialId, p_actor: c.get('user').id,
  });
  if (error?.code === 'P0002') return c.json({ success: false, error: 'That printed certificate could not be found in the batch.' }, 404);
  if (error?.code === 'P0001' || error?.code === '23505') {
    return c.json({ success: false, error: 'This code or recipient already has a print assignment, or the issued certificate is no longer eligible.' }, 409);
  }
  if (error || !data) return c.json({ success: false, error: 'Could not confirm assignment. Reload before retrying.' }, 503);
  return c.json({ success: true, ...data });
});
