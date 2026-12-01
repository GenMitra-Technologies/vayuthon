import { adminBroadcastRouter } from './targeted-broadcasts.ts';
import { adminAccommodationRouter } from './admin-accommodation.ts';
import { adminBadgesRouter } from './admin-badges.ts';
import { adminAttributionRouter } from './admin-attribution.ts';
import { adminEventOperationsRouter } from './admin-event-operations.ts';
import { adminFinanceRouter } from './admin-finance.ts';
import { adminAccountsRouter } from './admin-accounts.ts';
import { adminEventSettingsRouter } from './admin-event-settings.ts';
import { adminReferralsRouter } from './admin-referrals.ts';
import { adminCollegesRouter } from './admin-colleges.ts';
import { adminCollegeRankingsRouter } from './admin-college-rankings.ts';
import { adminJudgingRouter } from './admin-judging.ts';
import { adminPresentationRouter } from './admin-presentation.ts';
import { adminContentRouter } from './admin-content.ts';
import { adminComplaintsRouter } from './admin-complaints.ts';
import { adminConsentRouter } from './admin-consent.ts';
import { conductRouter } from './conduct.ts';
import { juryWorkflowRouter } from './jury-workflow.ts';
import { Hono } from 'hono';
import { adminRosterRouter } from './admin-roster.ts';
import { adminCoordinatorOperationsRouter } from './admin-coordinator-operations.ts';
import { adminRegistrationFollowUpRouter } from './admin-registration-follow-up.ts';
import { adminFeedbackRouter } from './event-feedback.ts';
import { requireAuth } from '../middleware/auth.ts';

export const adminRouter = new Hono<{ Bindings: Record<string, string> }>();

// Validate malformed grant role names before the shared admin guard so they
// consistently return a client error without revealing any account data.
adminRouter.patch('/staff-role-grants', async (c, next) => {
  const body = await c.req.json().catch(() => null);
  if (!['volunteer', 'onboarder', 'helpdesk', 'coordinator', 'captain', 'participant', 'judge', 'mentor', 'ambassador', 'admin', 'super_admin'].includes(body?.role)) {
    return c.json({ success: false, error: 'Choose a supported role.' }, 400);
  }
  (c as any).set('validatedRoleGrantBody', body);
  await next();
});

// Strict Bearer Auth middleware for admin endpoints (supports Supabase admin/super_admin JWT and ADMIN_API_TOKEN)
adminRouter.use('*', requireAuth(['admin', 'super_admin']));
adminRouter.route('/', adminRosterRouter);
adminRouter.route('/', adminAccountsRouter);
adminRouter.route('/', adminRegistrationFollowUpRouter);
adminRouter.route('/', adminCoordinatorOperationsRouter);
adminRouter.route('/', adminComplaintsRouter);
adminRouter.route('/', adminContentRouter);
adminRouter.route('/', adminAccommodationRouter);
adminRouter.route('/', adminPresentationRouter);
adminRouter.route('/', adminJudgingRouter);
adminRouter.route('/', adminCollegeRankingsRouter);
adminRouter.route('/', adminReferralsRouter);
adminRouter.route('/', adminEventSettingsRouter);
adminRouter.route('/', adminCollegesRouter);
adminRouter.route('/', adminFinanceRouter);
adminRouter.route('/', adminEventOperationsRouter);
adminRouter.route('/', adminAttributionRouter);
adminRouter.route('/consent', adminConsentRouter);
adminRouter.route('/feedback', adminFeedbackRouter);
adminRouter.route('/jury-workflow', juryWorkflowRouter);
adminRouter.route('/conduct', conductRouter);
adminRouter.route('/badges', adminBadgesRouter);
adminRouter.route('/broadcasts', adminBroadcastRouter);
