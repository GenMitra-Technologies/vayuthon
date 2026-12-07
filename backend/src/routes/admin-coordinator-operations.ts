import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminCoordinatorOperationsRouter = new Hono<{ Bindings: Record<string, string> }>();

adminCoordinatorOperationsRouter.get('/coordinator-operations', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const [operations, profiles] = await Promise.all([db.listCoordinatorOperations(c.env.EDITION_SLUG || '2026'), db.listAllUsers()]);
    const coordinatorProfiles = profiles.filter((profile: any) => profile.role === 'coordinator');
    const capabilities = await db.listCoordinatorCapabilities(coordinatorProfiles.map((profile: any) => profile.id));
    const coordinators = coordinatorProfiles.map((profile: any) => ({ id: profile.id, fullName: profile.full_name, email: profile.email, ...capabilities[profile.id] }));
    return c.json({ success: true, coordinators, ...operations });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to load coordinator operations.' }, 500); }
});

adminCoordinatorOperationsRouter.put('/coordinator-capabilities/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const canManageOperations = body?.canManageOperations === true;
  const canManageContent = body?.canManageContent === true;
  if (!canManageOperations && !canManageContent) return c.json({ success: false, error: 'Select at least one coordinator workstream.' }, 400);
  try {
    const db = new DatabaseService(c.env);
    const profile = await db.getProfile(c.req.param('id'));
    if (!profile || profile.role !== 'coordinator') return c.json({ success: false, error: 'Capabilities can only be set for a coordinator.' }, 400);
    const capabilities = await db.setCoordinatorCapabilities(c.req.param('id'), { canManageOperations, canManageContent });
    return c.json({ success: true, capabilities });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update coordinator capabilities.' }, 500); }
});

adminCoordinatorOperationsRouter.post('/coordinator-assignments', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const assignmentType = body?.assignmentType;
  const coordinatorId = typeof body?.coordinatorId === 'string' && body.coordinatorId ? body.coordinatorId : null;
  const zone = typeof body?.zone === 'string' ? body.zone.trim().slice(0, 120) : '';
  const instructions = typeof body?.instructions === 'string' ? body.instructions.trim() : '';
  const shiftStart = typeof body?.shiftStart === 'string' && body.shiftStart ? body.shiftStart : null;
  const shiftEnd = typeof body?.shiftEnd === 'string' && body.shiftEnd ? body.shiftEnd : null;
  if (!['zone', 'shift', 'session', 'volunteers', 'resources', 'announcements'].includes(assignmentType) || instructions.length < 3 || instructions.length > 1500 || (shiftStart && Number.isNaN(Date.parse(shiftStart))) || (shiftEnd && Number.isNaN(Date.parse(shiftEnd))) || (shiftStart && shiftEnd && Date.parse(shiftEnd) <= Date.parse(shiftStart))) return c.json({ success: false, error: 'Provide a task type, valid instructions, and valid shift times.' }, 400);
  try {
    const db = new DatabaseService(c.env);
    if (coordinatorId) { const profile = await db.getProfile(coordinatorId); const capabilities = await db.getCoordinatorCapabilities(coordinatorId); if (!profile || profile.role !== 'coordinator' || !capabilities.can_manage_operations) return c.json({ success: false, error: 'Tasks can only be assigned to an operations coordinator.' }, 400); }
    const assignment = await db.createCoordinatorAssignment({ editionSlug: c.env.EDITION_SLUG || '2026', coordinatorId, assignmentType, zone, shiftStart, shiftEnd, instructions, createdBy: c.get('user').id });
    return c.json({ success: true, assignment }, 201);
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to create assignment.' }, 500); }
});

adminCoordinatorOperationsRouter.patch('/coordinator-assignments/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const coordinatorId = typeof body?.coordinatorId === 'string' && body.coordinatorId ? body.coordinatorId : null;
  try {
    const db = new DatabaseService(c.env);
    if (coordinatorId) { const profile = await db.getProfile(coordinatorId); const capabilities = await db.getCoordinatorCapabilities(coordinatorId); if (!profile || profile.role !== 'coordinator' || !capabilities.can_manage_operations) return c.json({ success: false, error: 'Tasks can only be reassigned to an operations coordinator.' }, 400); }
    const assignment = await db.reassignCoordinatorAssignment(c.req.param('id'), coordinatorId);
    if (!assignment) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true, assignment });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update task assignment.' }, 500); }
});

adminCoordinatorOperationsRouter.delete('/coordinator-assignments/:id', async (c) => {
  try {
    const removed = await new DatabaseService(c.env).removeCoordinatorAssignment(c.req.param('id'));
    if (!removed) return c.json({ success: false, error: 'Assignment not found.' }, 404);
    return c.json({ success: true });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to delete task.' }, 500); }
});

adminCoordinatorOperationsRouter.patch('/coordinator-incidents/:id', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const status = body?.status;
  const resolutionNote = typeof body?.resolutionNote === 'string' ? body.resolutionNote.trim() : '';
  if (!['open', 'in_progress', 'resolved'].includes(status) || resolutionNote.length > 1000) return c.json({ success: false, error: 'Provide a valid incident status and optional resolution note.' }, 400);
  try {
    const changes = typeof body?.resolutionNote === 'string'
      ? { status, resolution_note: resolutionNote || null }
      : { status };
    const incident = await new DatabaseService(c.env).updateOperationalIncident(c.req.param('id'), changes);
    if (!incident) return c.json({ success: false, error: 'Incident not found.' }, 404);
    return c.json({ success: true, incident });
  } catch (err: any) { return c.json({ success: false, error: err.message || 'Unable to update incident.' }, 500); }
});
