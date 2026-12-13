import { Hono } from 'hono';
import { isAdditionalRole } from '../../../shared/staff-roles.ts';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminAccountsRouter = new Hono<{ Bindings: Record<string, string> }>();

adminAccountsRouter.post('/users/:id/access-session', requireAuth(['super_admin']), async (c) => {
  const body = await c.req.json().catch(() => null);
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 8 || reason.length > 500) return c.json({ success: false, error: 'Enter a troubleshooting reason (8 to 500 characters).' }, 400);
  const db = new DatabaseService(c.env);
  const profileId = c.req.param('id');
  const profile = profileId ? await db.getProfile(profileId) : null;
  if (!profile || ['admin', 'super_admin'].includes(profile.role)) return c.json({ success: false, error: 'Eligible individual account not found.' }, 404);
  try {
    const session = await db.createAccountImpersonation({ id: profile.id, email: profile.email }, c.get('user'), reason);
    return c.json({ success: true, ...session, account: { id: profile.id, email: profile.email, fullName: profile.full_name, role: profile.role } });
  } catch (error: any) {
    console.error('[AdminAccountAccess] Could not create access session:', error?.message || error);
    return c.json({ success: false, error: 'Could not start account access. Apply the latest database migration and retry.' }, 503);
  }
});

/**
 * List all users with role assignments
 * GET /api/admin/users
 */
adminAccountsRouter.get('/users', requireAuth(['super_admin']), async (c) => {
  const db = new DatabaseService(c.env);
  c.header('Cache-Control', 'no-store');
  if (c.req.query('view') === 'overview') {
    const { users, totalUsers } = await db.getAdminUserOverview();
    return c.json({
      success: true,
      totalUsers,
      users: users.map((user) => ({ id: user.id, email: user.email, fullName: user.full_name, role: user.role, createdAt: user.created_at })),
    });
  }
  const profiles = await db.listAllUsers();

  return c.json({
    success: true,
    totalUsers: profiles.length,
    users: profiles.map((p: any) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      role: p.role,
      phone: p.phone,
      organization: p.organization,
      createdAt: p.created_at,
    })),
  });
});

const roleGrantAuth = requireAuth(['admin', 'super_admin']);
const getRoleGrants = async (c: any) => {
  const email = c.req.query('email')?.trim().toLowerCase();
  if (!email || !email.includes('@') || email.length > 254) {
    return c.json({ success: false, error: 'Enter the account email address.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const account = await db.findStaffRoleAccount(email);
  if (!account) {
    return c.json({ success: false, error: 'No eligible account found.' }, 404);
  }
  const roles = await db.getRoleGrants(account.id);
  c.header('Cache-Control', 'no-store');
  return c.json({ success: true, account: {
    id: account.id, email: account.email, fullName: account.full_name, primaryRole: account.role, grants: roles,
  } });
};
adminAccountsRouter.get('/role-grants', roleGrantAuth, getRoleGrants);
adminAccountsRouter.get('/staff-role-grants', roleGrantAuth, getRoleGrants); // Legacy endpoint alias.

const updateRoleGrant = async (c: any) => {
  const body = c.get('validatedRoleGrantBody') ?? await c.req.json().catch(() => null);
  if (typeof body?.profileId !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(body.profileId)
    || typeof body.granted !== 'boolean') {
    return c.json({ success: false, error: 'Choose an account and a supported role.' }, 400);
  }
  if (['admin', 'super_admin'].includes(body.role) && c.get('role') !== 'super_admin') {
    return c.json({ success: false, error: 'Only a super administrator can grant administrative roles.' }, 403);
  }
  const db = new DatabaseService(c.env);
  if (!await db.setRoleGrant(body.profileId, body.role, body.granted, c.get('user').id)) {
    return c.json({ success: false, error: 'That role grant cannot be changed for this account.' }, 409);
  }
  return c.json({ success: true });
};
// Validate malformed role names before authorization so callers receive a
// deterministic client error without exposing account state.
const validateRoleGrantBody = async (c: any, next: any) => {
  const body = await c.req.json().catch(() => null);
  if (!isAdditionalRole(body?.role)) {
    return c.json({ success: false, error: 'Choose a supported role.' }, 400);
  }
  c.set('validatedRoleGrantBody', body);
  await next();
};
adminAccountsRouter.patch('/role-grants', validateRoleGrantBody, roleGrantAuth, updateRoleGrant);
adminAccountsRouter.patch('/staff-role-grants', validateRoleGrantBody, roleGrantAuth, updateRoleGrant); // Legacy endpoint alias.

/**
 * Promote or update a user's role
 * PATCH /api/admin/users/:id/role
 */
adminAccountsRouter.patch('/users/:id/role', requireAuth(['super_admin']), async (c) => {
  const userId = c.req.param('id');
  if (!userId) {
    return c.json({ success: false, error: 'Missing user ID' }, 400);
  }
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ success: false, error: 'Invalid account payload' }, 400);
  }

  const validRoles = ['super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'];
  if (!body.role || !validRoles.includes(body.role)) {
    return c.json(
      {
        success: false,
        error: `Invalid role specified. Allowed roles: [${validRoles.join(', ')}]`,
      },
      400
    );
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateUserRole(userId, body.role);
    return c.json({
      success: true,
      message: `User role updated to ${body.role}`,
      user: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating user role:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Create a staff account directly from the admin workspace.
 * Email delivery is intentionally not implied here: the admin sets a temporary
 * password and can share it through their approved event communication channel.
 */
adminAccountsRouter.post('/staff', requireAuth(['super_admin']), async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ success: false, error: 'Invalid account payload' }, 400);
  }

  const allowedRoles = ['super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'captain', 'participant'];
  const coordinatorWorkstreams = ['operations', 'content', 'both'];
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || fullName.length < 2 || password.length < 8 || !/^[6-9]\d{9}$/.test(phone) || !allowedRoles.includes(body.role)) {
    return c.json({ success: false, error: 'Provide a name, valid email, 10-digit mobile number, temporary password (8+ characters), and a valid role.' }, 400);
  }
  if (body.role === 'coordinator' && body.coordinatorWorkstream && !coordinatorWorkstreams.includes(body.coordinatorWorkstream)) {
    return c.json({ success: false, error: 'Invalid coordinator workstream.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const result = await db.signUpUser({
      email,
      password,
      fullName,
      role: body.role,
      autoConfirm: true,
      phone,
      organization: typeof body.organization === 'string' ? body.organization.trim() : undefined,
    });
    if (body.role === 'coordinator') {
      const workstream = body.coordinatorWorkstream;
      const canManageOperations = workstream !== 'content';
      const canManageContent = workstream === 'content' || workstream === 'both';
      await db.setCoordinatorCapabilities(result.user.id, { canManageOperations, canManageContent });
    }
    return c.json({
      success: true,
      message: `${body.role} account added successfully. Share the temporary password securely.`,
      user: result.user,
    }, 201);
  } catch (err: any) {
    const message = err.message || 'Unable to add staff account';
    return c.json({ success: false, error: message }, message.includes('already') ? 409 : 400);
  }
});
