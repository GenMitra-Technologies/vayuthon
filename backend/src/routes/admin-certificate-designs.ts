import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod/v4';
import { certificateTemplateError } from '../services/certificate-template-validation.ts';

export const adminCertificateDesignsRouter = new Hono<{ Bindings: Record<string, string> }>();
const kinds = z.enum(['participant', 'winner', 'special_award']);
const input = z.object({ name: z.string().trim().min(1).max(100), kind: kinds, design: z.unknown() }).strict();
const idSchema = z.string().uuid();
const summary = 'id,name,kind,created_at';
const pageSize = 25;
const database = (env: Record<string, string>) =>
  createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

adminCertificateDesignsRouter.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) {
    return c.json({ success: false, error: 'Saved design storage is unavailable.' }, 503);
  }
  await next();
});

adminCertificateDesignsRouter.get('/', async (c) => {
  const kind = kinds.safeParse(c.req.query('kind') ?? 'participant');
  const page = z.coerce.number().int().min(1).max(1000).safeParse(c.req.query('page') ?? '1');
  if (!kind.success || !page.success) return c.json({ success: false, error: 'Invalid certificate type or page.' }, 400);
  const start = (page.data - 1) * pageSize;
  const { data, error } = await database(c.env).from('certificate_design_versions').select(summary)
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq('kind', kind.data)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).range(start, start + pageSize);
  if (error) return c.json({ success: false, error: 'Could not load saved certificate designs.' }, 500);
  return c.json({ success: true, designs: data.slice(0, pageSize), hasMore: data.length > pageSize });
});

adminCertificateDesignsRouter.get('/:id', async (c) => {
  const id = idSchema.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid design ID.' }, 400);
  const { data, error } = await database(c.env).from('certificate_design_versions').select(summary + ',design')
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq('id', id.data).maybeSingle();
  if (error) return c.json({ success: false, error: 'Could not load this certificate design.' }, 500);
  if (!data) return c.json({ success: false, error: 'Saved design not found.' }, 404);
  return c.json({ success: true, design: data });
});

// Allow space for the 5 MB design plus its JSON wrapper; leave other API limits unchanged.
const savedDesignBodyLimit = bodyLimit({
  maxSize: 5_120_000,
  onError: c => c.json({ success: false, error: 'This design is too large to save. Reduce the background or logo image size and try again.' }, 413),
});

adminCertificateDesignsRouter.post('/', savedDesignBodyLimit, async (c) => {
  const parsed = input.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ success: false, error: 'Enter a name and choose a valid certificate type.' }, 400);
  const validationError = certificateTemplateError(parsed.data.design, { single: true });
  if (validationError) return c.json({ success: false, error: validationError }, 400);
  const { data, error } = await database(c.env).from('certificate_design_versions')
    .insert({ ...parsed.data, edition_slug: c.env.EDITION_SLUG || '2026' }).select(summary).single();
  if (error) return c.json({ success: false, error: 'Could not save this certificate design.' }, 500);
  return c.json({ success: true, design: data }, 201);
});
