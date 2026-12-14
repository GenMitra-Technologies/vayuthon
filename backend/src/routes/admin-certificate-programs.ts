import { Hono } from 'hono';
import { z } from 'zod';
import { DatabaseService } from '../services/supabase.ts';

export const adminCertificateProgramsRouter = new Hono<{ Bindings: Record<string, string> }>();
const uuid = z.string().uuid();
const revision = z.number().int().min(0).max(2147483646);
const fields = z.object({
  name: z.string().trim().min(2).max(80), title: z.string().trim().min(2).max(100),
  subtitle: z.string().trim().max(100), description: z.string().trim().max(300),
  theme: z.enum(['classic', 'academic', 'professional']), is_active: z.boolean(),
});
const createSchema = fields.strict();
const editSchema = fields.extend({ revision }).strict();
const issueSchema = z.object({
  revision, name: z.string().trim().min(2).max(120), email: z.string().trim().max(254).email(),
  reference: z.string().trim().max(100), approved: z.literal(true),
}).strict();
const pageSize = 20;
const offsetFor = (query?: string) => Math.min(10_000, Math.max(0, (Number.parseInt(query || '1', 10) || 1) - 1) * pageSize);

adminCertificateProgramsRouter.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  if (!user || user.impersonation || !['admin', 'super_admin'].includes(user.role)) {
    return c.json({ success: false, error: 'Administrator access is required.' }, 403);
  }
  await next();
});

adminCertificateProgramsRouter.get('/', async (c) => {
  try {
    const result = await new DatabaseService(c.env).listCertificatePrograms(c.env.EDITION_SLUG || '2026', offsetFor(c.req.query('page')), pageSize);
    return c.json({ success: true, ...result });
  } catch {
    return c.json({ success: false, error: 'Could not load certificate types.' }, 503);
  }
});

adminCertificateProgramsRouter.post('/', async (c) => {
  const input = createSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Check the certificate type name and design fields.' }, 400);
  try {
    const result = await new DatabaseService(c.env).saveCertificateProgram(c.env.EDITION_SLUG || '2026', input.data, c.get('user').id);
    if (result.conflict) return c.json({ success: false, error: result.conflict }, 409);
    return c.json({ success: true, program: result.program }, 201);
  } catch {
    return c.json({ success: false, error: 'Could not confirm the certificate type was saved. Reload before retrying.' }, 503);
  }
});

adminCertificateProgramsRouter.patch('/:id', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  const input = editSchema.safeParse(await c.req.json().catch(() => null));
  if (!id.success || !input.success) return c.json({ success: false, error: 'Check the certificate type and design fields.' }, 400);
  const { revision: version, ...design } = input.data;
  try {
    const result = await new DatabaseService(c.env).saveCertificateProgram(c.env.EDITION_SLUG || '2026', design, c.get('user').id, { id: id.data, revision: version });
    if (result.conflict) return c.json({ success: false, error: result.conflict }, 409);
    return c.json({ success: true, program: result.program });
  } catch {
    return c.json({ success: false, error: 'Could not confirm the certificate type was updated. Reload before retrying.' }, 503);
  }
});

adminCertificateProgramsRouter.get('/:id/issued', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json({ success: false, error: 'Invalid certificate type.' }, 400);
  try {
    const result = await new DatabaseService(c.env).getProgramCertificateHistory(c.env.EDITION_SLUG || '2026', id.data, offsetFor(c.req.query('page')), pageSize);
    return c.json({ success: true, ...result });
  } catch {
    return c.json({ success: false, error: 'Could not load assignment history.' }, 503);
  }
});

adminCertificateProgramsRouter.post('/:id/issue', async (c) => {
  const id = uuid.safeParse(c.req.param('id'));
  const input = issueSchema.safeParse(await c.req.json().catch(() => null));
  if (!id.success || !input.success) return c.json({ success: false, error: 'Enter a valid recipient and confirm approval.' }, 400);
  try {
    const result = await new DatabaseService(c.env).issueProgramCertificate(c.env.EDITION_SLUG || '2026', id.data, input.data.revision, input.data, c.get('user').id);
    if (result.conflict) return c.json({ success: false, error: result.conflict }, 409);
    return c.json({ success: true, ...result.certificate });
  } catch {
    return c.json({ success: false, error: 'Could not confirm assignment. Check history before retrying.' }, 503);
  }
});
