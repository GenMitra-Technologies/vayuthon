import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

export const reviewerRouter = new Hono<{ Bindings: Record<string, string> }>();
reviewerRouter.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  await next();
});
reviewerRouter.use('*', requireAuth(['reviewer']));
reviewerRouter.use('*', async (c, next) => {
  if (c.get('user').impersonation) return c.json({ error: 'Switch back to your own account to access research notes.' }, 403);
  return next();
});

const pageSchema = z.coerce.number().int().min(1).max(10000);
const noteSchema = z.strictObject({
  problemStatement: z.string().min(1).max(10000),
  summary: z.string().trim().min(1).max(6000),
  revision: z.number().int().min(0).max(2147483646),
});
const pageSize = 24;

reviewerRouter.get('/projects', async (c) => {
  const page = pageSchema.safeParse(c.req.query('page') ?? '1');
  const search = z.string().trim().max(100).safeParse(c.req.query('search') ?? '');
  if (!page.success || !search.success) return c.json({ error: 'Invalid page.' }, 400);
  try {
    const data = await new DatabaseService(c.env).reviewerProjects.list(c.env.EDITION_SLUG || '2026', (page.data - 1) * pageSize, pageSize, search.data);
    return c.json({ ...data, pageSize });
  } catch {
    return c.json({ error: 'Could not load projects. Try again.' }, 503);
  }
});

reviewerRouter.get('/projects/:teamId', async (c) => {
  const id = z.uuid().safeParse(c.req.param('teamId'));
  if (!id.success) return c.json({ error: 'Project not found.' }, 404);
  try {
    const data = await new DatabaseService(c.env).reviewerProjects.detail(c.env.EDITION_SLUG || '2026', id.data, c.get('user').id);
    if (!data) return c.json({ error: 'Project not found.' }, 404);
    return c.json(data);
  } catch {
    return c.json({ error: 'Could not load this project. Try again.' }, 503);
  }
});

reviewerRouter.put('/projects/:teamId/research', async (c) => {
  const id = z.uuid().safeParse(c.req.param('teamId'));
  const parsed = noteSchema.safeParse(await c.req.json().catch(() => null));
  if (!id.success) return c.json({ error: 'Project not found.' }, 404);
  if (!parsed.success) return c.json({ error: 'Enter a research summary of 1 to 6,000 characters.' }, 400);
  try {
    const note = await new DatabaseService(c.env).reviewerProjects.save(c.env.EDITION_SLUG || '2026', id.data, c.get('user').id, parsed.data);
    return c.json({ note });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === '42501') return c.json({ error: 'Reviewer access is no longer available.' }, 403);
    if (code === 'P0002') return c.json({ error: 'Project not found.' }, 404);
    if (code === 'P0001') return c.json({ error: 'The problem statement or your saved summary changed. Reload the problem statement before saving.' }, 409);
    return c.json({ error: 'Could not confirm the save. Your draft is still here.' }, 503);
  }
});
