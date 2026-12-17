import { closeExpiredRegistrationCheckouts } from './services/close-expired-registration-checkouts.ts';
import { isAllowedOrigin } from './utils/allowed-origins.ts';
export { isAllowedOrigin } from './utils/allowed-origins.ts';
import { broadcastFeedRouter } from './routes/targeted-broadcasts.ts';
import { processBroadcastEmails } from './services/targeted-broadcasts.ts';
import { teamJoinRouter } from './routes/team-join.ts';
import { memberConsentRouter } from './routes/member-consent.ts';
import { privacyRouter } from './routes/privacy.ts';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { nextEditionInterestRouter } from './routes/next-edition-interest.ts';
import { configRouter } from './routes/config.ts';
import { registrationsRouter } from './routes/registrations.ts';
import { paymentsRouter } from './routes/payments.ts';
import { staffBadgeRouter } from './routes/admin-badges.ts';
import { adminRouter } from './routes/admin.ts';
import { showcaseManagementRouter, showcasePresentationRouter } from './routes/showcase-registration.ts';
import { authRouter } from './routes/auth.ts';
import { squadRouter } from './routes/squad.ts';
import { judgeRouter } from './routes/judge.ts';
import { reviewerRouter } from './routes/reviewer.ts';
import { mentorRouter } from './routes/mentor.ts';
import { volunteerRouter } from './routes/volunteer.ts';
import { coordinatorRouter } from './routes/coordinator.ts';
import { onboarderRouter } from './routes/onboarder.ts';
import { helpdeskRouter } from './routes/helpdesk.ts';
import { contentRouter } from './routes/content.ts';
import { feedbackRouter } from './routes/feedback.ts';
import { eventFeedbackRouter } from './routes/event-feedback.ts';
import { leaderboardRouter } from './routes/leaderboard.ts';
import { collegesRouter } from './routes/colleges.ts';
import { ambassadorsRouter } from './routes/ambassadors.ts';
import { referralsRouter } from './routes/referrals.ts';
import { analyticsRouter } from './routes/analytics.ts';
import { rateLimiter } from './middleware/rate-limiter.ts';
import { DatabaseService } from './services/supabase.ts';
import { ReminderService } from './services/reminder-service.ts';

export interface Env {
  EDITION_SLUG?: string;
  ENVIRONMENT?: string;
  PUBLIC_SITE_URL?: string;
  API_BASE_URL?: string;
  ALLOWED_ORIGINS?: string;
  CONSENT_HASH_SALT?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  CASHFREE_APP_ID?: string;
  CASHFREE_SECRET_KEY?: string;
  CASHFREE_API_VERSION?: string;
  CASHFREE_NOTIFY_URL?: string;
  CASHFREE_RETURN_URL?: string;
  ADMIN_API_TOKEN?: string;
  ALLOW_SIMULATED_PAYMENTS?: string;
  USE_MOCK_STORAGE?: string;
  RATE_LIMITER?: {
    limit: (options: { key: string }) => Promise<{ success: boolean }>;
  };
}

const app = new Hono<{ Bindings: Env }>();

// Keep malformed role names a client error even for callers without admin access.
app.patch('/api/admin/staff-role-grants', async (c, next) => {
  const body: unknown = await c.req.raw.clone().json().catch(() => null);
  const role = body && typeof body === 'object' && 'role' in body ? body.role : null;
  if (!['volunteer', 'onboarder', 'helpdesk', 'coordinator'].includes(role as string)) {
    return c.json({ success: false, error: 'Choose a supported role.' }, 400);
  }
  c.set('validatedRoleGrantBody', body as import('./middleware/auth.ts').ValidatedRoleGrantBody);
  await next();
});

// 1. Logger
app.use('*', async (c, next) => {
  await next();
  // Only a route template is logged; never a raw path, query, header or body.
  console.log(JSON.stringify({ method: c.req.method, route: c.req.routePath || 'unmatched', status: c.res.status }));
});

// Apply the restricted CORS policy before request limits so errors remain readable.
app.use(
  '*',
  cors({
    origin: (origin, c) => {
      // Allow requests with no origin (e.g. server-to-server webhook, curl, health probes)
      if (!origin) return '*';
      return isAllowedOrigin(origin, c.env) ? origin : null;
    },
    // Admin content toggles and delete actions use PUT/DELETE. They must be
    // listed here so browser preflight succeeds before a protected mutation.
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-College-Token', 'X-Requested-With', 'X-Vayuthon-Session', 'x-webhook-signature', 'x-webhook-timestamp', 'x-razorpay-signature'],
    credentials: true,
    maxAge: 86400, // Cache preflight for 24 hours
  })
);

// Badge designs can include embedded raster logos. Other requests keep the standard limit.
const requestLimit = (kilobytes: number) => bodyLimit({
  maxSize: kilobytes * 1024,
  onError: c => c.json({
    success: false,
    error: `Payload Too Large: Maximum allowed request size is ${kilobytes} KB.`,
  }, 413),
});
const standardLimit = requestLimit(100);
const interestLimit = requestLimit(2);
const badgeDesignLimit = requestLimit(3700);
app.use('*', (c, next) => {
  // Authenticated certificate artwork routes apply their own bounded upload limits.
  if ((c.req.method === 'POST' && c.req.path === '/api/admin/certificate-designs')
    || (c.req.method === 'PUT' && c.req.path === '/api/admin/certificate-template')
    || (c.req.method === 'PUT' && /^\/api\/admin\/certificate-programs\/[^/]+\/design$/.test(c.req.path))) return next();
  const uploadsArtwork = (c.req.method === 'PUT' && (c.req.path === '/api/admin/badges/design'
    || /^\/api\/admin\/badges\/design-versions\/[^/]+$/.test(c.req.path)))
    || (c.req.method === 'POST' && (c.req.path === '/api/admin/badges/batches' || c.req.path === '/api/admin/badges/design-versions'));
  const savesInterest = c.req.method === 'POST' && c.req.path === '/api/next-edition-interest';
  return (uploadsArtwork ? badgeDesignLimit : savesInterest ? interestLimit : standardLimit)(c, next);
});

// Rate limits on sensitive API endpoints.
// Rate limiters are registered BEFORE CSRF so staging/production binding failures (500)
// take precedence over CSRF checks (403).
app.use('/api/registrations', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/next-edition-interest', rateLimiter({ limit: 5, windowSeconds: 60 }));
app.use('/api/registrations/waitlist', rateLimiter({ limit: 15, windowSeconds: 60 }));
app.use('/api/registrations/waitlist-access', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/registrations/feedback', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/registrations/unsubscribe', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/onboarder/captains', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/onboarder/cash-payments/*', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/helpdesk/desk-collections/prepare', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/helpdesk/*', rateLimiter({ limit: 40, windowSeconds: 60 }));
app.use('/api/squad/spot-register', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/squad/payment/retry', rateLimiter({ limit: 10, windowSeconds: 60 }));
app.use('/api/payments/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/admin/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/showcase/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/auth/register', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/auth/login', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/auth/refresh', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/auth/logout', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/auth/recover-password', rateLimiter({ limit: 20, windowSeconds: 60 }));
app.use('/api/auth/forgot-password', rateLimiter({ limit: 5, windowSeconds: 60 }));
app.use('/api/auth/resend-confirmation', rateLimiter({ limit: 5, windowSeconds: 60 }));
app.use('/api/event-badges/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/colleges/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/leaderboard/*', rateLimiter({ limit: 120, windowSeconds: 60 }));
app.use('/api/ambassadors/me', rateLimiter({ limit: 8, windowSeconds: 60 }));
app.use('/api/ambassadors/*', rateLimiter({ limit: 30, windowSeconds: 60 }));
app.use('/api/referrals/*', rateLimiter({ limit: 60, windowSeconds: 60 }));
app.use('/api/analytics/*', rateLimiter({ limit: 120, windowSeconds: 60 }));
app.use('/api/event-feedback', rateLimiter({ limit: 5, windowSeconds: 60 }));

// CSRF Protection for state-changing operations (runs after rate limiters)
app.use('/api/*', async (c, next) => {
  const method = c.req.method;

  // Only check CSRF for state-changing methods
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const path = c.req.path;

    // Exclude webhook endpoints from CSRF (they use signature validation)
    const isWebhook = path.includes('/webhook') || path.includes('/payments/verify-webhook');

    // CSRF protection only in staging/production
    const environment = (c.env.ENVIRONMENT || 'development').toLowerCase();
    const isProductionEnv = environment === 'staging' || environment === 'production';

    if (!isWebhook && isProductionEnv) {
      const origin = c.req.header('Origin');
      const referer = c.req.header('Referer');
      const requestedWith = c.req.header('X-Requested-With');
      const authHeader = c.req.header('Authorization');
      const secFetchSite = c.req.header('Sec-Fetch-Site');

      // 1. Explicit AJAX header
      const hasCustomHeader = requestedWith === 'XMLHttpRequest';

      // 2. Authorization header (Bearer tokens cannot be forged by cross-site forms)
      const hasAuthHeader = Boolean(authHeader && authHeader.startsWith('Bearer '));

      // 3. Same-origin or same-site navigation
      const isSameSite = secFetchSite === 'same-origin' || secFetchSite === 'same-site';

      // 4. Validated Origin header
      const isValidOrigin = Boolean(origin && isAllowedOrigin(origin, c.env));

      // 5. Validated Referer header (fallback when Origin is omitted)
      let isValidReferer = false;
      if (!origin && referer) {
        try {
          const refererOrigin = new URL(referer).origin;
          isValidReferer = isAllowedOrigin(refererOrigin, c.env);
        } catch {
          isValidReferer = false;
        }
      }

      // Allow if request has custom header, valid origin/referer, Bearer auth, or is same-site
      const isAllowed = hasCustomHeader || hasAuthHeader || isValidOrigin || isValidReferer || isSameSite;

      // Also allow non-browser clients (no Origin, no Referer, and no Cookie)
      const isNonBrowserClient = !origin && !referer && !c.req.header('Cookie');

      if (!isAllowed && !isNonBrowserClient) {
        console.warn('CSRF protection blocked request', { method });
        return c.json({
          success: false,
          error: 'Invalid request origin. Please ensure requests include proper headers.'
        }, 403);
      }
    }
  }

  await next();
});

// Health Check
app.get('/api/health', (c) => {
  return c.json({
    status: 'healthy',
    edition: c.env.EDITION_SLUG || '2026',
    environment: c.env.ENVIRONMENT || 'development',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Mount Routes
app.route('/api/config', configRouter);
app.route('/api/registrations', registrationsRouter);
app.route('/api/next-edition-interest', nextEditionInterestRouter);
app.route('/api/payments', paymentsRouter);
app.route('/api/admin/showcase', showcaseManagementRouter);
app.route('/api/showcase/presentation', showcasePresentationRouter);
app.route('/api/admin', adminRouter);
app.route('/api/event-badges', staffBadgeRouter);
app.route('/api/auth', authRouter);
app.route('/api/privacy', privacyRouter);
app.route('/api/consent', memberConsentRouter);
app.route('/api/squad', squadRouter);
app.route('/api/team-join', teamJoinRouter);
app.route('/api/judge', judgeRouter);
app.route('/api/reviewer', reviewerRouter);
app.route('/api/mentor', mentorRouter);
app.route('/api/volunteer', volunteerRouter);
app.route('/api/coordinator', coordinatorRouter);
app.route('/api/onboarder', onboarderRouter);
app.route('/api/helpdesk', helpdeskRouter);
app.route('/api/content', contentRouter);
app.route('/api/broadcasts', broadcastFeedRouter);
app.route('/api/feedback', feedbackRouter);
app.route('/api/event-feedback', eventFeedbackRouter);
app.route('/api/leaderboard', leaderboardRouter);
app.route('/api/colleges', collegesRouter);
app.route('/api/ambassadors', ambassadorsRouter);
app.route('/api/referrals', referralsRouter);
app.route('/api/analytics', analyticsRouter);

// Global 404
app.notFound((c) => {
  return c.json({ success: false, error: 'Route not found' }, 404);
});

// Global Error Handler with production sanitization
app.onError((err, c) => {
  console.error('Unhandled Worker Exception:', err);
  const isProd = c.env?.ENVIRONMENT === 'production';
  return c.json(
    {
      success: false,
      error: 'Internal server error',
      message: isProd
        ? 'An unexpected error occurred. Please contact event administration.'
        : err.message,
    },
    500
  );
});

export default Object.assign(app, {
  async scheduled(event: any, env: any, ctx: any) {
    const cron = event?.cron;
    if (env.ENVIRONMENT === 'production' && ['29 18 15 12 *', '*/15 * * * *'].includes(cron)) {
      try {
        await closeExpiredRegistrationCheckouts(env);
      } catch {
        console.error('[Registration cutoff] Cashfree cleanup could not be verified; next scheduled pass retries.');
      }
      if (cron === '29 18 15 12 *') return;
    }
    // Daily snapshot at 18:30 UTC or weekly at 03:30 UTC Monday
    if (!cron || cron === '30 18 * * *' || cron === '30 3 * * 1') {
      try {
        const db = new DatabaseService(env);
        const snapshotDate = new Date().toISOString().split('T')[0];
        await db.createLeaderboardSnapshot(cron === '30 3 * * 1' ? 'weekly' : 'daily');
        console.log(`[CRON] Scheduled leaderboard snapshot created for ${snapshotDate}`);
      } catch (err) {
        console.error('[CRON] Failed to create scheduled leaderboard snapshot:', err);
      }
    }

    try {
      await new ReminderService(env).processWorkflowEmails();
    } catch (err) {
      console.error('[CRON] Failed to process workflow emails:', err);
    }

    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        await processBroadcastEmails(env);
      } catch (err) {
        console.error('[CRON] Failed to process broadcast emails:', err);
      }
    }

    // Process abandoned reminders on scheduled runs
    try {
      const reminderService = new ReminderService(env);
      const result = await reminderService.processAbandonedReminders();
      console.log(`[CRON] Abandoned reminders processed: ${result.sent} sent, ${result.skipped} skipped`);
    } catch (err) {
      console.error('[CRON] Failed to process abandoned reminders:', err);
    }
  },
});
