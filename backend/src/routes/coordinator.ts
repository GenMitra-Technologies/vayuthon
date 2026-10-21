import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

export const coordinatorRouter = new Hono<{ Bindings: Record<string, string> }>();
coordinatorRouter.use('*', requireAuth(['coordinator', 'admin']));

coordinatorRouter.get('/overview', async (c) => {
  try {
    const counts = await new DatabaseService(c.env).getCoordinatorSummary(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, counts });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load coordinator operations.' }, 500); }
});

coordinatorRouter.get('/assignments', async (c) => {
  try {
    const assignments = await new DatabaseService(c.env).listCoordinatorAssignments(c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, assignments });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load assignments.' }, 500); }
});

coordinatorRouter.get('/incidents', async (c) => {
  try {
    const incidents = await new DatabaseService(c.env).listCoordinatorIncidents(c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, incidents });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load incidents.' }, 500); }
});

coordinatorRouter.patch('/assignments/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const status = body?.status;
  const completionNote = typeof body?.completionNote === 'string' ? body.completionNote.trim() : '';
  if (!['assigned', 'in_progress', 'done', 'blocked'].includes(status) || completionNote.length > 1000) return c.json({ success: false, error: 'Provide a valid task status and an optional note up to 1000 characters.' }, 400);
  try {
    const assignment = await new DatabaseService(c.env).updateCoordinatorAssignment(c.req.param('id'), c.get('user').id, status, completionNote);
    if (!assignment) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true, assignment });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update assignment.' }, 500); }
});

coordinatorRouter.post('/incidents', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const zone = typeof body?.zone === 'string' ? body.zone.trim().slice(0, 120) : '';
  const severity = body?.severity;
  if (title.length < 3 || title.length > 160 || description.length < 3 || description.length > 2000 || !['low', 'medium', 'high', 'critical'].includes(severity)) return c.json({ success: false, error: 'Provide an incident title, description, and severity.' }, 400);
  try {
    const incident = await new DatabaseService(c.env).createOperationalIncident({ editionSlug: c.env.EDITION_SLUG || '2026', title, description, zone, severity, reportedBy: c.get('user').id });
    return c.json({ success: true, incident }, 201);
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to report incident.' }, 500); }
});
