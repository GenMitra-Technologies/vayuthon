import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

export const coordinatorRouter = new Hono<{ Bindings: Record<string, string> }>();
coordinatorRouter.use('*', requireAuth(['coordinator', 'admin', 'super_admin'], { allowStaffGrants: true }));

async function hasCapability(c: any, capability: 'operations' | 'content') {
  const role = c.get('user').role;
  if (role === 'admin' || role === 'super_admin') return true;
  const permissions = await new DatabaseService(c.env).getCoordinatorCapabilities(c.get('user').id);
  return capability === 'operations' ? permissions.can_manage_operations : permissions.can_manage_content;
}

async function requireCapability(c: any, capability: 'operations' | 'content') {
  if (await hasCapability(c, capability)) return null;
  return c.json({ success: false, error: `This coordinator account does not have ${capability} access.` }, 403);
}

coordinatorRouter.get('/capabilities', async (c) => {
  const role = c.get('user').role;
  if (role === 'admin' || role === 'super_admin') return c.json({ success: true, capabilities: { canManageOperations: true, canManageContent: true } });
  try {
    const capabilities = await new DatabaseService(c.env).getCoordinatorCapabilities(c.get('user').id);
    return c.json({ success: true, capabilities: { canManageOperations: capabilities.can_manage_operations, canManageContent: capabilities.can_manage_content } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load coordinator access.' }, 500);
  }
});

coordinatorRouter.get('/overview', async (c) => {
  const denied = await requireCapability(c, 'operations'); if (denied) return denied;
  try {
    const overview = await new DatabaseService(c.env).getCoordinatorOverview(c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, ...overview });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load coordinator operations.' }, 500); }
});

coordinatorRouter.get('/assignments', async (c) => {
  const denied = await requireCapability(c, 'operations'); if (denied) return denied;
  try {
    const assignments = await new DatabaseService(c.env).listCoordinatorAssignments(c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, assignments });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load assignments.' }, 500); }
});

coordinatorRouter.get('/incidents', async (c) => {
  const denied = await requireCapability(c, 'operations'); if (denied) return denied;
  try {
    const incidents = await new DatabaseService(c.env).listCoordinatorIncidents(c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, incidents });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load incidents.' }, 500); }
});

coordinatorRouter.patch('/assignments/:id', async (c) => {
  const denied = await requireCapability(c, 'operations'); if (denied) return denied;
  const body: any = await c.req.json().catch(() => null);
  const status = body?.status;
  const completionNote = typeof body?.completionNote === 'string' ? body.completionNote.trim() : undefined;
  if (!['assigned', 'in_progress', 'done', 'blocked'].includes(status) || (completionNote?.length ?? 0) > 1000) return c.json({ success: false, error: 'Provide a valid task status and an optional note up to 1000 characters.' }, 400);
  try {
    const assignment = await new DatabaseService(c.env).updateCoordinatorAssignment(c.req.param('id'), c.get('user').id, status, completionNote);
    if (!assignment) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true, assignment });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update assignment.' }, 500); }
});

coordinatorRouter.post('/incidents', async (c) => {
  const denied = await requireCapability(c, 'operations'); if (denied) return denied;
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

const contentMethods: Record<string, { list: string; update: string }> = {
  schedule: { list: 'getSchedule', update: 'updateScheduleItem' },
  prizes: { list: 'getPrizes', update: 'updatePrize' },
  sponsors: { list: 'getSponsors', update: 'updateSponsor' },
  rules: { list: 'getRules', update: 'updateRule' },
  announcements: { list: 'getAnnouncements', update: 'updateAnnouncement' },
};

coordinatorRouter.get('/content/:resource', async (c) => {
  const denied = await requireCapability(c, 'content'); if (denied) return denied;
  const key = c.req.param('resource');
  const resource = Object.prototype.hasOwnProperty.call(contentMethods, key) ? contentMethods[key] : undefined;
  if (!resource) return c.json({ success: false, error: 'Unknown content resource.' }, 404);
  try {
    const db: any = new DatabaseService(c.env);
    const items = await db[resource.list](c.env.EDITION_SLUG || '2026', true);
    return c.json({ success: true, items });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load content.' }, 500); }
});

coordinatorRouter.patch('/content/:resource/:id', async (c) => {
  const denied = await requireCapability(c, 'content'); if (denied) return denied;
  const key = c.req.param('resource');
  const resource = Object.prototype.hasOwnProperty.call(contentMethods, key) ? contentMethods[key] : undefined;
  const body: any = await c.req.json().catch(() => null);
  if (!resource) return c.json({ success: false, error: 'Unknown content resource.' }, 404);
  if (typeof body?.isActive !== 'boolean') return c.json({ success: false, error: 'Only publication status can be changed from the coordinator workspace.' }, 400);
  try {
    const db: any = new DatabaseService(c.env);
    const item = await db[resource.update](c.req.param('id'), { is_active: body.isActive });
    return c.json({ success: true, item });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update content.' }, 500); }
});
