import { readSessionBearer } from '../services/browser-session.ts';
import type { Context, Next } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { timingSafeEqual } from '../utils/crypto.ts';
import type { AppRole } from '../types/index.ts';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  impersonation?: { mode?: 'squad' | 'account'; teamId?: string; teamName?: string; targetUserId?: string; targetEmail?: string; targetFullName?: string; targetRole?: AppRole; reason: string; sessionId: string; expiresAt: string; adminId: string; adminEmail: string };
}

export interface ValidatedRoleGrantBody {
  profileId: string;
  role: AppRole;
  granted: boolean;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
    role: AppRole;
    validatedRoleGrantBody: ValidatedRoleGrantBody;
  }
}

/**
 * Authentication middleware with optional role-based access control.
 * Supports:
 * 1. Supabase Auth JWT / Mock Session tokens
 * 2. Static ADMIN_API_TOKEN (for automated CI/CD and break-glass admin ops)
 */
export function requireAuth(allowedRoles?: AppRole[], { allowStaffGrants = true } = {}) {
  return async (c: Context<{ Bindings: Record<string, string> }>, next: Next) => {
    const token = readSessionBearer(c);
    if (!token) {
      return c.json(
        { success: false, error: 'Unauthorized: Missing or invalid session. Please sign in again.' },
        401,
      );
    }

    // 1. Primary: Validate user session token against DatabaseService (Supabase Auth / Mock)
    const db = new DatabaseService(c.env);
    let user: AuthUser | null = null;
    let sessionLookupFailed = false;
    try {
      const u = await db.getUserByToken(token);
      if (u) {
        user = {
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          role: u.role as AppRole,
        };
      }
    } catch (err: any) {
      sessionLookupFailed = true;
      console.error('[AuthMiddleware] Session validation failed');
    }
    let impersonation = null as Awaited<ReturnType<DatabaseService['getSquadImpersonationByToken']>>;
    if (!user) {
      try { impersonation = await db.getSquadImpersonationByToken(token) as typeof impersonation; } catch { }
      if (impersonation?.mode === 'account' && impersonation.targetUserId && impersonation.targetRole) {
        user = { id: impersonation.targetUserId, email: impersonation.targetEmail || '', fullName: impersonation.targetFullName || 'Account', role: impersonation.targetRole as AppRole, impersonation: { ...impersonation, adminId: '' } };
      } else if (impersonation) user = { id: `admin-squad:${impersonation.sessionId}`, email: impersonation.adminEmail, fullName: `Super Admin · ${impersonation.teamName}`, role: 'captain', impersonation: { ...impersonation, adminId: '' } };
    }

    // 2. If user session is valid, enforce role-based access control (RBAC)
    if (user) {
      const tokenImpersonation = impersonation || (user.impersonation ? user.impersonation : null);
      if (tokenImpersonation?.mode === 'account') {
        const path = c.req.path;
        const blocked = path.startsWith('/api/admin') || ['/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/recover-password'].includes(path);
        if (blocked) return c.json({ success: false, error: 'Account access cannot open authentication or administrator routes.' }, 403);
        user = { ...user, impersonation: tokenImpersonation };
      } else if (tokenImpersonation) {
        if (!['captain', 'participant'].includes(user.role)) {
          return c.json({ success: false, error: 'Invalid squad access session.' }, 401);
        }
        const scopedPath = c.req.path.startsWith('/api/squad/') || c.req.path === '/api/auth/me' || c.req.path === '/api/auth/logout';
        if (!scopedPath) {
          return c.json({ success: false, error: 'This scoped session cannot access this resource.' }, 403);
        }
        user = { ...user, role: 'captain', impersonation: tokenImpersonation };
      }
      if (allowedRoles && allowedRoles.length > 0) {
        let authorizedRole = allowedRoles.includes(user.role) ? user.role : undefined;
        if (!authorizedRole && allowStaffGrants) {
          try {
            const grants = await db.getRoleGrants(user.id);
            authorizedRole = grants.find((role) => allowedRoles.includes(role));
          } catch (error: any) {
            // During a staged rollout the grants table may not exist yet. The
            // primary role remains authoritative until that migration lands.
            if (!isMissingStaffRoleGrants(error)) {
              return c.json({ success: false, error: 'Unable to verify staff access.' }, 503);
            }
          }
        }
        if (!authorizedRole) {
          return c.json(
            {
              success: false,
              error: `Forbidden: Role '${user.role}' does not have access to this resource. Required: [${allowedRoles.join(', ')}]`,
            },
            403
          );
        }
        c.set('role', authorizedRole);
      } else {
        c.set('role', user.role);
      }
      c.set('user', user);
      if (user.impersonation) c.header('Cache-Control', 'private, no-store');
      return await next();
    }

    // 3. Secondary: Support break-glass / CI-CD static ADMIN_API_TOKEN for admin-only endpoints
    const isAdminOnly = Boolean(
      allowedRoles &&
      allowedRoles.length > 0 &&
      allowedRoles.every((role) => role === 'admin' || role === 'super_admin'),
    );
    const expectedAdminToken = c.env.ADMIN_API_TOKEN;

    if (isAdminOnly) {
      // SECURITY FIX: Enhanced admin token validation
      if (!expectedAdminToken || typeof expectedAdminToken !== 'string') {
        console.error('CRITICAL: ADMIN_API_TOKEN is not configured. Admin endpoints failing closed.');
        return c.json(
          { success: false, error: 'Server misconfiguration: Admin authentication credential is not configured.' },
          500
        );
      }

      const trimmed = expectedAdminToken.trim();
      const environment = (c.env.ENVIRONMENT || 'development').toLowerCase();
      const isTestEnv = environment === 'test' || environment === 'development';

      // Basic length check
      if (trimmed.length < 32) {
        console.error('CRITICAL: ADMIN_API_TOKEN is too short (< 32 characters). Admin endpoints failing closed.');
        return c.json(
          { success: false, error: 'Server misconfiguration: Admin authentication credential is insecure.' },
          500
        );
      }

      // Check for blocked terms (all environments)
      const lower = trimmed.toLowerCase();
      const blockedTerms = ['placeholder', 'changeme', 'example'];
      const hasBlockedTerm = blockedTerms.some(term => lower.includes(term));

      if (hasBlockedTerm) {
        console.error('CRITICAL: ADMIN_API_TOKEN contains blocked terms. Admin endpoints failing closed.');
        return c.json(
          { success: false, error: 'Server misconfiguration: Admin authentication credential is insecure.' },
          500
        );
      }

      // Check character diversity and patterns only in staging/production
      if (!isTestEnv) {
        const hasLower = /[a-z]/.test(trimmed);
        const hasUpper = /[A-Z]/.test(trimmed);
        const hasDigit = /[0-9]/.test(trimmed);
        const hasSpecial = /[^a-zA-Z0-9]/.test(trimmed);
        const charClasses = [hasLower, hasUpper, hasDigit, hasSpecial].filter(Boolean).length;

        if (charClasses < 3) {
          console.error('CRITICAL: ADMIN_API_TOKEN lacks sufficient entropy (needs 3+ character types). Admin endpoints failing closed.');
          return c.json(
            { success: false, error: 'Server misconfiguration: Admin authentication credential is insecure.' },
            500
          );
        }

        // Check for repetitive patterns
        if (/(.)\1{5,}/.test(trimmed)) {
          console.error('CRITICAL: ADMIN_API_TOKEN contains repetitive patterns. Admin endpoints failing closed.');
          return c.json(
            { success: false, error: 'Server misconfiguration: Admin authentication credential is insecure.' },
            500
          );
        }
      }

      if (timingSafeEqual(token, expectedAdminToken)) {
        const adminUser: AuthUser = {
          id: 'system_admin',
          email: 'admin@vayuthon.genmitra.com',
          fullName: 'System Administrator',
          role: 'super_admin',
        };
        c.set('user', adminUser);
        c.set('role', 'super_admin');
        return await next();
      }

      if (sessionLookupFailed) {
        return c.json({ success: false, error: 'Session verification is temporarily unavailable.' }, 503);
      }

      return c.json(
        { success: false, error: 'Forbidden: Invalid admin token or session.' },
        403
      );
    }

    if (sessionLookupFailed) {
      return c.json({ success: false, error: 'Session verification is temporarily unavailable.' }, 503);
    }

    // 4. Default for non-admin endpoints with unresolvable session
    return c.json(
      { success: false, error: 'Unauthorized: Invalid or expired session token. Please sign in again.' },
      401
    );
  };
}

/** The grants table is optional while its migration is rolling out. */
function isMissingStaffRoleGrants(error: any) {
  return error?.code === 'PGRST205' || error?.code === '42P01'
    || (error?.code === 'PGRST200' && /staff_role_grants/i.test(String(error?.message || '')));
}

/** Optional administrator access for public endpoints. Never infer privilege from token shape. */
export async function isAuthenticatedAdmin(c: Context<{ Bindings: Record<string, string> }>): Promise<boolean> {
  if (!c.req.header('Authorization')) return false;
  let granted = false;
  await requireAuth(['admin', 'super_admin'])(c, async () => { granted = true; });
  return granted;
}
