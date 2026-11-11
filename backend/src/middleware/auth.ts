import type { Context, Next } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { timingSafeEqual } from '../utils/crypto.ts';
import type { AppRole } from '../types/index.ts';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
    role: AppRole;
  }
}

/**
 * Authentication middleware with optional role-based access control.
 * Supports:
 * 1. Supabase Auth JWT / Mock Session tokens
 * 2. Static ADMIN_API_TOKEN (for automated CI/CD and break-glass admin ops)
 */
export function requireAuth(allowedRoles?: AppRole[]) {
  return async (c: Context<{ Bindings: Record<string, string> }>, next: Next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json(
        { success: false, error: 'Unauthorized: Missing or invalid Authorization header.' },
        401
      );
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return c.json(
        { success: false, error: 'Unauthorized: Bearer token cannot be empty.' },
        401
      );
    }

    // 1. Primary: Validate user session token against DatabaseService (Supabase Auth / Mock)
    const db = new DatabaseService(c.env);
    let user: AuthUser | null = null;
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
      console.error('[AuthMiddleware] Error validating session token:', err.message);
    }

    // 2. If user session is valid, enforce role-based access control (RBAC)
    if (user) {
      if (allowedRoles && allowedRoles.length > 0) {
        if (!allowedRoles.includes(user.role)) {
          return c.json(
            {
              success: false,
              error: `Forbidden: Role '${user.role}' does not have access to this resource. Required: [${allowedRoles.join(', ')}]`,
            },
            403
          );
        }
      }

      c.set('user', user);
      c.set('role', user.role);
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
      if (
        !expectedAdminToken ||
        expectedAdminToken.trim().length < 32 ||
        expectedAdminToken.toLowerCase().includes('placeholder') ||
        expectedAdminToken.toLowerCase().includes('changeme')
      ) {
        console.error('CRITICAL: ADMIN_API_TOKEN is unconfigured or insecure (< 32 characters or default placeholder). Admin endpoints failing closed.');
        return c.json(
          { success: false, error: 'Server misconfiguration: Admin authentication credential is not configured or insecure (< 32 characters).' },
          500
        );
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

      return c.json(
        { success: false, error: 'Forbidden: Invalid admin token or session.' },
        403
      );
    }

    // 4. Default for non-admin endpoints with unresolvable session
    return c.json(
      { success: false, error: 'Unauthorized: Invalid or expired session token. Please sign in again.' },
      401
    );
  };
}

/** Optional administrator access for public endpoints. Never infer privilege from token shape. */
export async function isAuthenticatedAdmin(c: Context<{ Bindings: Record<string, string> }>): Promise<boolean> {
  if (!c.req.header('Authorization')) return false;
  let granted = false;
  await requireAuth(['admin', 'super_admin'])(c, async () => { granted = true; });
  return granted;
}
