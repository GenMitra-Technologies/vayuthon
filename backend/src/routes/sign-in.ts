import type { Context } from 'hono';
import { canStartBrowserSession, isBrowserSessionRequest, signInSession } from '../services/browser-session.ts';
import { DatabaseService } from '../services/supabase.ts';
import { LoginUserInputSchema } from '../types/index.ts';

export async function handleSignIn(c: Context<{ Bindings: Record<string, string> }>, ambassadorOnly = false) {
  const mode = c.req.header('X-Vayuthon-Session');
  const ambassadorLogin = ambassadorOnly || mode === 'ambassador';
  const invalidCredentials = () => c.json({ success: false, error: 'Invalid email or password' }, 401);
  if (!canStartBrowserSession(c)) {
    return c.json({ success: false, error: 'Invalid session request.' }, 403);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    if (ambassadorLogin) return invalidCredentials();
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = LoginUserInputSchema.safeParse(body);
  if (!parseResult.success) {
    if (ambassadorLogin) return invalidCredentials();
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.issues.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
      400
    );
  }

  const input = parseResult.data;
  const db = new DatabaseService(c.env);

  try {
    const result = await db.signInUser({
      email: input.email,
      password: input.password,
    });

    if (ambassadorLogin) {
      const ambassador = await db.getAmbassadorForAuthUser(result.user.id);
      if (ambassador?.status !== 'approved') return invalidCredentials();
    }
    const facultySession = !ambassadorLogin && (
      mode === 'faculty' || (mode === 'cookie' && isBrowserSessionRequest(c) && Boolean(result.user.email)
        && await db.hasApprovedSpocCollege(result.user.email))
    );
    return c.json({
      success: true,
      message: 'Authentication successful',
      user: result.user,
      session: signInSession(c, result.session, facultySession),
    });
  } catch (err: any) {
    if (ambassadorLogin) return invalidCredentials();
    console.warn('[AuthRoute] Login failed');
    const msg = (err.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      return c.json({
        success: false,
        error: 'Your email address has not been confirmed yet. Please check your inbox for the confirmation link.',
        code: 'EMAIL_NOT_CONFIRMED',
      }, 401);
    }
    return invalidCredentials();
  }
}
