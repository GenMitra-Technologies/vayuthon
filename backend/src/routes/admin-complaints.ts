import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { RecordCoordinatorActionSchema, UpdateSquadComplaintSchema } from '../types/index.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminComplaintsRouter = new Hono<{ Bindings: Record<string, string> }>();

adminComplaintsRouter.get('/complaints', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const status = c.req.query('status') || undefined;
    const category = c.req.query('category') || undefined;
    const severity = c.req.query('severity') || undefined;
    const complaints = await db.listAdminComplaints(c.env.EDITION_SLUG || '2026', { status, category, severity });
    return c.json({ success: true, complaints });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to list complaints.' }, 500);
  }
});

adminComplaintsRouter.patch('/complaints/:id', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parsed = UpdateSquadComplaintSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid complaint updates.' }, 400);
  }

  try {
    const db = new DatabaseService(c.env);
    if (parsed.data.assignedCoordinatorId) {
      const coordinator = await db.getProfile(parsed.data.assignedCoordinatorId);
      if (!coordinator || coordinator.role !== 'coordinator') {
        return c.json({ success: false, error: 'Target assignee must be an active coordinator.' }, 400);
      }
    }

    const complaint = await db.updateSquadComplaint(c.req.param('id'), parsed.data);
    if (!complaint) return c.json({ success: false, error: 'Complaint not found.' }, 404);
    return c.json({ success: true, complaint });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to update complaint.' }, 500);
  }
});

adminComplaintsRouter.post('/coordinators/:id/action', async (c) => {
  const adminUser = c.get('user');
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parsed = RecordCoordinatorActionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid coordinator action data.' }, 400);
  }

  try {
    const db = new DatabaseService(c.env);
    const coordinatorId = c.req.param('id');
    const profile = await db.getProfile(coordinatorId);
    if (!profile) return c.json({ success: false, error: 'Coordinator profile not found.' }, 404);

    // Apply immediate state mutations based on action type
    if (parsed.data.actionType === 'role_downgrade') {
      await db.updateProfile(coordinatorId, { role: 'volunteer' });
    } else if (parsed.data.actionType === 'deactivate') {
      await db.setCoordinatorCapabilities(coordinatorId, { canManageOperations: false, canManageContent: false });
    }

    const action = await db.recordCoordinatorAction({
      editionSlug: c.env.EDITION_SLUG || '2026',
      coordinatorId,
      adminId: adminUser.id,
      actionType: parsed.data.actionType,
      reason: parsed.data.reason,
      complaintId: parsed.data.complaintId,
      newZone: parsed.data.newZone,
      metadata: parsed.data.metadata,
    });

    return c.json({ success: true, action }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to record coordinator action.' }, 500);
  }
});

adminComplaintsRouter.get('/coordinator-actions', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const coordinatorId = c.req.query('coordinatorId') || undefined;
    const actions = await db.listCoordinatorActions(c.env.EDITION_SLUG || '2026', coordinatorId);
    return c.json({ success: true, actions });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load coordinator actions.' }, 500);
  }
});
