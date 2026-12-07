import { z } from 'zod/v4';
import { rateLimiter } from '../middleware/rate-limiter.ts';
import { handleSignIn } from './sign-in.ts';
import { canStartBrowserSession, clearBrowserCookies, clearFacultyCookie, hasBoundBrowserSession, isBrowserSessionRequest, isFacultySession, issueBrowserSession, readBrowserRefresh, readSessionBearer, signInSession } from '../services/browser-session.ts';
import { invalidateLeaderboardCache } from './leaderboard.ts';
import { modalConsentEvents, consentEvents, consentEvidence } from '../services/consent.ts';
import { allChoices } from '../../../shared/consent.ts';
import { ConsentChoicesSchema } from '../types/index.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  RegisterUserInputSchema,
  ForgotPasswordInputSchema,
  RecoverPasswordInputSchema,
} from '../types/index.ts';

export const authRouter = new Hono<{ Bindings: Record<string, string> }>();

const loginEmailInput = z.object({
  newEmail: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(1).max(1024),
}).strict();

authRouter.post('/login-email', rateLimiter({ limit: 5, windowSeconds: 60 }), requireAuth(['captain', 'participant'], { allowStaffGrants: false }), async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  if (user.impersonation || !isBrowserSessionRequest(c)) {
    return c.json({ success: false, error: 'Sign in to your own account to change your login email.' }, 403);
  }
  if (c.env.BUILDER_LOGIN_EMAIL_CHANGE_ENABLED !== 'true') {
    return c.json({ success: false, error: 'Login email changes are not available right now.' }, 503);
  }
  const input = loginEmailInput.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Enter a valid new email and your current password.' }, 400);
  const currentEmail = user.email.trim().toLowerCase();
  if (!currentEmail || currentEmail === input.data.newEmail) return c.json({ success: false, error: 'Enter a different email address.' }, 400);
  try {
    const result = await new DatabaseService(c.env).requestLoginEmailChange({
      userId: user.id, currentEmail, ...input.data,
    });
    if (result === 'reauthenticate') return c.json({ success: false, error: 'The current password could not be verified.' }, 403);
    if (result === 'rejected') return c.json({ success: false, error: 'This email could not be used. Try another address or contact the helpdesk.' }, 409);
    if (result === 'pending') return c.json({ success: true, status: 'pending_confirmation' }, 202);
  } catch { /* Do not log submitted addresses or credentials. */ }
  return c.json({ success: false, error: 'Unable to start the email change right now. Try again later.' }, 503);
});


/**
 * Register a new user account
 * POST /api/auth/register
 */
authRouter.post('/register', async (c) => {
  if (!canStartBrowserSession(c)) {
    return c.json({ success: false, error: 'Invalid session request.' }, 403);
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = RegisterUserInputSchema.safeParse(body);
  if (!parseResult.success) {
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
  const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
  const db = new DatabaseService(c.env);

  try {
    const isTestEnv = c.env.ENVIRONMENT === 'test';
    const result = await db.signUpUser({
      email: input.email,
      password: input.password,
      fullName: input.fullName,
      // Public sign-up must never be a path to a privileged dashboard role.
      // Staff accounts are provisioned by an administrator.
      role: input.role === 'captain' ? 'captain' : 'participant',
      phone: input.phone,
      // Organization / institution is determined once the user creates or joins a
      // verified squad (or updates their verified profile affiliation), never free-typed at signup.
      organization: undefined,
      shareWithSponsors: false,
      linkedinUrl: input.linkedinUrl,
      githubUrl: input.githubUrl,
      autoConfirm: isTestEnv,
    });

    await db.recordConsentEvents(modalConsentEvents(input.email, c.env.EDITION_SLUG || '2026', input.consents, 'self_web', evidence, result.user.id));

    return c.json(
      {
        success: true,
        message: result.emailConfirmationRequired
          ? 'Registration successful! A confirmation email has been dispatched. Please verify your email before logging in.'
          : 'Registration successful',
        user: result.user,
        session: signInSession(c, result.session),
        emailConfirmationRequired: Boolean(result.emailConfirmationRequired),
      },
      201
    );
  } catch (err: any) {
    console.error('[AuthRoute] Registration error:', err.message);
    const msg = err.message || 'Registration failed';
    const statusCode = msg.includes('already registered') || msg.includes('mobile number is already linked') ? 409 : 400;
    return c.json({ success: false, error: msg }, statusCode);
  }
});

/**
 * Log in with existing credentials
 * POST /api/auth/login
 */
authRouter.post('/login', c => handleSignIn(c));

authRouter.post('/refresh', async (c) => {
  c.header('Cache-Control', 'no-store');
  if (!isBrowserSessionRequest(c)) {
    return c.json({ success: false, error: 'Invalid session request.' }, 403);
  }
  const authorization = c.req.header('Authorization');
  const handle = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;
  const token = readBrowserRefresh(c, handle);
  if (!token) return c.json({ success: false, error: 'Sign in again.' }, 401);
  try {
    const result = await new DatabaseService(c.env).refreshBrowserSession(token);
    if (!result) {
      clearBrowserCookies(c);
      return c.json({ success: false, error: 'Sign in again.' }, 401);
    }
    return c.json({
      success: true,
      userId: result.userId,
      session: issueBrowserSession(c, result.session),
    });
  } catch {
    return c.json({ success: false, error: 'Session renewal is temporarily unavailable.' }, 503);
  }
});

authRouter.post('/logout', async (c) => {
  if (!isBrowserSessionRequest(c)) {
    return c.json({ success: false, error: 'Invalid session request.' }, 403);
  }
  const authorization = c.req.header('Authorization');
  const handle = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;
  const token = readSessionBearer(c);
  if (token) {
    const scoped = await new DatabaseService(c.env).getSquadImpersonationByToken(token).catch(() => null);
    if (scoped) {
      await new DatabaseService(c.env).endSquadImpersonation(scoped.sessionId, scoped.adminId).catch(() => undefined);
      clearBrowserCookies(c);
      return c.json({ success: true });
    }
  }
  if (isFacultySession(handle)) {
    // Never clear a newer faculty cookie in response to a stale portal tab.
    if (!token) return c.json({ success: true });
    clearFacultyCookie(c);
    try {
      await new DatabaseService(c.env).revokeBrowserSession(token);
      return c.json({ success: true });
    } catch {
      return c.json({ success: false, error: 'Session revocation is temporarily unavailable.' }, 503);
    }
  }
  const refreshToken = readBrowserRefresh(c, handle);
  if (hasBoundBrowserSession(c) && !refreshToken && !(handle?.startsWith('cookie:') && token)) {
    return c.json({ success: false, error: 'The browser session has changed.' }, 409);
  }
  clearBrowserCookies(c);
  try {
    const db = new DatabaseService(c.env);
    const revoked = token && await db.revokeBrowserSession(token);
    if (!revoked && refreshToken) {
      const refreshed = await db.refreshBrowserSession(refreshToken);
      if (refreshed && !await db.revokeBrowserSession(refreshed.session.access_token)) {
        return c.json({ success: false, error: 'Session revocation could not be confirmed.' }, 503);
      }
    }
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Session revocation is temporarily unavailable.' }, 503);
  }
});

/**
 * Resend confirmation email
 * POST /api/auth/resend-confirmation
 */
authRouter.post('/resend-confirmation', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const email = (typeof body === 'object' && body !== null && 'email' in body && typeof (body as any).email === 'string')
    ? (body as any).email.trim().toLowerCase()
    : '';

  if (!email || !email.includes('@')) {
    return c.json({ success: false, error: 'A valid email address is required' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    await db.resendConfirmationEmail(email);
    return c.json({
      success: true,
      message: 'If an unconfirmed account exists with this email address, a new confirmation link has been dispatched.',
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to resend confirmation email' }, 500);
  }
});

/**
 * Request password recovery email
 * POST /api/auth/forgot-password
 */
authRouter.post('/forgot-password', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = ForgotPasswordInputSchema.safeParse(body);
  if (!parseResult.success) {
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

  const { email } = parseResult.data;
  const db = new DatabaseService(c.env);

  try {
    await db.requestPasswordReset(email);
    return c.json({
      success: true,
      message: 'If an account exists with this email, a password reset link has been sent.',
    });
  } catch (err: any) {
    console.error('[AuthRoute] Forgot password error:', err.message);
    // Maintain security: always return success message so email enumeration is mitigated
    return c.json({
      success: true,
      message: 'If an account exists with this email, a password reset link has been sent.',
    });
  }
});

authRouter.post('/recover-password', async (c) => {
  c.header('Cache-Control', 'no-store');
  const input = RecoverPasswordInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Enter a valid reset link and a password with 8 to 100 characters.' }, 400);

  try {
    const result = await new DatabaseService(c.env).recoverPassword(input.data.tokenHash, input.data.password);
    if (result.error) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Could not reset your password. Please try again.' }, 503);
  }
});

/**
 * Get current authenticated user session & profile
 * GET /api/auth/me
 */
authRouter.get('/me', requireAuth(), async (c) => {
  c.header('Cache-Control', 'no-store');
  const user = c.get('user');
  if (user.impersonation) {
    const db = new DatabaseService(c.env);
    if (user.impersonation.mode === 'account') {
      const profile = await db.getProfile(user.id!);
      if (!profile) return c.json({ success: false, error: 'The selected account profile is unavailable.' }, 404);
      const participant = ['captain', 'participant'].includes(profile.role) ? await db.getParticipantForUser(user.id, profile.email).catch(() => null) : null;
      const targetRoles: string[] = [profile.role];
      const ambassadorRecord = await db.getAmbassadorForAuthUser(user.id).catch(() => null);
      if (ambassadorRecord?.status === 'approved' && !targetRoles.includes('ambassador')) targetRoles.push('ambassador');
      try {
        for (const grant of await db.getRoleGrants(user.id)) {
          if (!targetRoles.includes(grant)) targetRoles.push(grant);
        }
      } catch (error: unknown) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
        if (code !== 'PGRST205' && code !== '42P01' && !(code === 'PGRST200' && /staff_role_grants/i.test(String((error as any)?.message || '')))) {
          console.error('[AuthRoute] Impersonated staff role grants lookup failed', typeof code === 'string' ? code : '');
          return c.json({ success: false, error: 'Unable to verify account access.' }, 503);
        }
      }
      return c.json({ success: true, user: {
        id: user.id, email: profile.email || user.email, fullName: profile.full_name || user.fullName, role: profile.role, roles: targetRoles,
        phone: participant?.phone || profile.phone || '', organization: participant?.organization || profile.organization || '',
        participantStatus: participant?.participant_status || 'student', college: participant?.college || '', collegeId: participant?.college_id || null,
        degree: participant?.degree || '', graduationYear: participant?.graduation_year || null, jobRole: participant?.job_role || '',
        profileComplete: true, isAdminImpersonation: true, troubleshootingMode: false,
        impersonation: { mode: 'account', targetUserId: user.id, targetEmail: profile.email, targetFullName: profile.full_name, targetRole: profile.role, reason: user.impersonation.reason, sessionId: user.impersonation.sessionId, expiresAt: user.impersonation.expiresAt, adminEmail: user.impersonation.adminEmail },
      } });
    }
    const team = await db.getTeamById(user.impersonation.teamId!);
    if (user.id.startsWith('admin-squad:')) {
      const captain = (team as any)?.participants?.find((member: any) => member.is_captain) || null;
      return c.json({ success: true, user: {
        id: user.id, email: captain?.email || team?.captain_email || user.email,
        fullName: captain?.name || team?.captain_name || user.fullName, role: 'captain', roles: ['captain'],
        phone: captain?.phone || team?.captain_phone || '', organization: captain?.college || captain?.organization || '',
        participantStatus: captain?.participant_status || 'student', college: captain?.college || '', collegeId: captain?.college_id || null,
        degree: captain?.degree || '', graduationYear: captain?.graduation_year || null, jobRole: captain?.job_role || '',
        profileComplete: true, isAdminImpersonation: true, troubleshootingMode: true,
        impersonation: { teamId: user.impersonation.teamId, teamName: user.impersonation.teamName, reason: user.impersonation.reason, sessionId: user.impersonation.sessionId, expiresAt: user.impersonation.expiresAt, adminEmail: user.impersonation.adminEmail },
      } });
    }
    const captain = team?.participants?.find((member: any) => member.is_captain) || null;
    return c.json({ success: true, user: {
      id: user.id, email: captain?.email || team?.captain_email || user.email,
      fullName: captain?.name || team?.captain_name || user.fullName, role: 'captain', roles: ['captain'],
      phone: captain?.phone || team?.captain_phone || '', organization: captain?.college || captain?.organization || '',
      participantStatus: captain?.participant_status || 'student', college: captain?.college || '', collegeId: captain?.college_id || null,
      degree: captain?.degree || '', graduationYear: captain?.graduation_year || null, jobRole: captain?.job_role || '',
      profileComplete: true, isAdminImpersonation: true, troubleshootingMode: true,
      impersonation: { teamId: user.impersonation.teamId, teamName: user.impersonation.teamName, reason: user.impersonation.reason, sessionId: user.impersonation.sessionId, expiresAt: user.impersonation.expiresAt, adminEmail: user.impersonation.adminEmail },
    } });
  }
  if (user.id === 'system_admin') {
    return c.json({
      success: true,
      user: {
        ...user,
        roles: [user.role],
        phone: '',
        organization: 'VAYUTHON Core Platform',
        jobRole: 'System Administrator',
        bio: '',
        expertiseDomains: [],
        participantStatus: null,
        college: '',
        collegeId: null,
        degree: '',
        graduationYear: null,
        linkedinUrl: '',
        githubUrl: '',
        resumeUrl: '',
        isSystemToken: true,
      },
    });
  }

  const db = new DatabaseService(c.env);
  const profile = await db.getProfile(user.id);
  const isBuilderRole = user.role === 'captain' || user.role === 'participant';
  const participant = isBuilderRole ? await db.getParticipantForUser(user.id, user.email) : null;

  const hasSquadAffiliation = Boolean(participant);
  const participantStatus = isBuilderRole
    ? ((hasSquadAffiliation
        ? (participant as any)?.participant_status || (profile as any)?.participant_status
        : (profile as any)?.participant_status) || 'student')
    : ((profile as any)?.participant_status || null);
  const isAcademic = participantStatus === 'student' || participantStatus === 'alumni';
  const college = (hasSquadAffiliation
    ? (participant as any)?.college ?? (profile as any)?.college
    : (profile as any)?.college) || '';
  const collegeId = (hasSquadAffiliation
    ? (participant as any)?.college_id ?? (profile as any)?.college_id
    : (profile as any)?.college_id) || null;
  const degree = (hasSquadAffiliation
    ? (participant as any)?.degree ?? (profile as any)?.degree
    : (profile as any)?.degree) || '';
  const graduationYear = (hasSquadAffiliation
    ? (participant as any)?.graduation_year ?? (profile as any)?.graduation_year
    : (profile as any)?.graduation_year) ?? null;
  const jobRole = (hasSquadAffiliation
    ? (participant as any)?.job_role ?? (profile as any)?.job_role
    : (profile as any)?.job_role) || '';
  const rawOrganization = (hasSquadAffiliation
    ? (participant as any)?.organization || profile?.organization
    : profile?.organization) || '';
  const organization = isAcademic ? (college || rawOrganization) : rawOrganization;
  const fullName = String(user.fullName || (hasSquadAffiliation ? (participant as any)?.name : null) || '').trim();
  const phone = String((hasSquadAffiliation ? (participant as any)?.phone : null) || profile?.phone || '').trim();
  const requiredPhoneComplete = /^\d{10}$/.test(phone);
  const role = String(user.role || 'participant');
  const requiredProfileFields = [fullName.length >= 2, requiredPhoneComplete];
  if (role === 'captain' || role === 'participant') {
    requiredProfileFields.push(Boolean(participantStatus));
    if (participantStatus === 'student') requiredProfileFields.push(Boolean(college.trim()), Boolean(degree.trim()), graduationYear !== null);
    else if (participantStatus === 'alumni') requiredProfileFields.push(Boolean(college.trim()), graduationYear !== null);
    else requiredProfileFields.push(Boolean(rawOrganization.trim()), Boolean(jobRole.trim()));
  } else {
    requiredProfileFields.push(Boolean(rawOrganization.trim()), Boolean(jobRole.trim()));
  }
  if (role === 'mentor') requiredProfileFields.push(Array.isArray((profile as any)?.expertise_domains) && (profile as any).expertise_domains.length > 0);
  const profileComplete = requiredProfileFields.every(Boolean);
  const ambassadorRecord = await db.getAmbassadorForAuthUser(user.id).catch(() => null);

  const roles: string[] = [user.role];
  if (ambassadorRecord?.status === 'approved') roles.push('ambassador');
  try {
    for (const grant of await db.getRoleGrants(user.id)) {
      if (!roles.includes(grant)) roles.push(grant);
    }
  } catch (error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    // Keep primary workspaces available while the staff-grants migration is pending.
    if (code !== 'PGRST205' && code !== '42P01' && !(code === 'PGRST200' && /staff_role_grants/i.test(String((error as any)?.message || '')))) {
      console.error('[AuthRoute] Staff role grants lookup failed', typeof code === 'string' ? code : '');
      return c.json({ success: false, error: 'Unable to verify staff access.' }, 503);
    }
  }

  return c.json({
    success: true,
    user: {
      ...user,
      roles,
      profileComplete,
      canChangeLoginEmail: Boolean(profile && isBuilderRole && c.env.BUILDER_LOGIN_EMAIL_CHANGE_ENABLED === 'true'),
      ...(profile ? {
        phone: phone || profile.phone || '',
        organization,
        bio: profile.bio || '',
        publicId: profile.public_id,
        spotRegistrationAuthorized: Boolean(profile.spot_registration_authorized),
        shareWithSponsors: Boolean(profile.share_with_sponsors),
        linkedinUrl: profile.linkedin_url || '',
        githubUrl: profile.github_url || '',
        futurePlan: profile.future_plan || '',
        abroadTargetCountries: Array.isArray(profile.abroad_target_countries) ? profile.abroad_target_countries : [],
        abroadTargetIntake: profile.abroad_target_intake || '',
        abroadTargetDegree: profile.abroad_target_degree || '',
        resumeUrl: profile.resume_url || '',
        expertiseDomains: Array.isArray((profile as any).expertise_domains) ? (profile as any).expertise_domains : [],
      } : {}),
      ...(ambassadorRecord ? {
        ambassadorProfile: {
          referralCode: ambassadorRecord.referral_code,
          category: ambassadorRecord.type,
          status: ambassadorRecord.status,
          college: ambassadorRecord.college || '',
        },
      } : {}),
      participantStatus,
      college,
      collegeId,
      degree,
      graduationYear,
      jobRole,
      organization,
    },
  });
});

/**
 * Update authenticated user's profile
 * PATCH /api/auth/profile
 */
authRouter.patch('/profile', requireAuth(), async (c) => {
  const user = c.get('user');
  if (user.impersonation && user.impersonation.mode !== 'account') return c.json({ success: false, error: 'Profile updates are disabled in a squad troubleshooting session.' }, 403);
  if (user.id === 'system_admin') {
    return c.json({ success: false, error: 'Token-authenticated system_admin sessions do not have a mutable user profile.' }, 400);
  }
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ success: false, error: 'Invalid profile payload' }, 400);
  }

  if (body.consents !== undefined && !ConsentChoicesSchema.safeParse(body.consents).success) return c.json({ success: false, error: 'Invalid consent choices' }, 400);
  const allowedUpdates: Record<string, unknown> = {};
  if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) {
    allowedUpdates.full_name = body.fullName.trim();
  }
  if (typeof body.phone === 'string') {
    const phone = body.phone.trim();
    if (!/^\d{10}$/.test(phone)) {
      return c.json({ success: false, error: 'Phone number must contain exactly 10 digits.' }, 400);
    }
    allowedUpdates.phone = phone;
  }
  if (typeof body.bio === 'string') {
    allowedUpdates.bio = body.bio.trim().slice(0, 1000);
  }
  if (typeof body.organization === 'string') {
    allowedUpdates.organization = body.organization.trim();
  }
  if (typeof body.linkedinUrl === 'string') {
    allowedUpdates.linkedin_url = body.linkedinUrl.trim();
  }
  if (typeof body.githubUrl === 'string') {
    allowedUpdates.github_url = body.githubUrl.trim();
  }
  if (typeof body.futurePlan === 'string') {
    allowedUpdates.future_plan = body.futurePlan.trim();
  }
  if (Array.isArray(body.abroadTargetCountries)) {
    allowedUpdates.abroad_target_countries = body.abroadTargetCountries.filter((c: any) => typeof c === 'string');
  }
  if (typeof body.abroadTargetIntake === 'string') {
    allowedUpdates.abroad_target_intake = body.abroadTargetIntake.trim();
  }
  if (typeof body.abroadTargetDegree === 'string') {
    allowedUpdates.abroad_target_degree = body.abroadTargetDegree.trim();
  }
  if (typeof body.resumeUrl === 'string') {
    allowedUpdates.resume_url = body.resumeUrl.trim();
  }
  if (user.role === 'mentor' && Array.isArray(body.expertiseDomains)) {
    allowedUpdates.expertise_domains = Array.from(
      new Set(
        body.expertiseDomains
          .filter((d: unknown): d is string => typeof d === 'string')
          .map((d: string) => d.trim().toLowerCase())
          .filter(Boolean),
      ),
    ).slice(0, 12);
  }
  if (typeof body.participantStatus === 'string') {
    const validStatuses = ['student', 'alumni', 'professional', 'independent'];
    if (validStatuses.includes(body.participantStatus)) {
      allowedUpdates.participant_status = body.participantStatus;
    }
  }
  if (typeof body.college === 'string') {
    allowedUpdates.college = body.college.trim();
  }
  if (typeof body.collegeId === 'string' || body.collegeId === null) {
    allowedUpdates.college_id = body.collegeId || null;
  }
  if (typeof body.degree === 'string') {
    allowedUpdates.degree = body.degree.trim();
  }
  if (typeof body.graduationYear === 'number' || body.graduationYear === null) {
    allowedUpdates.graduation_year = body.graduationYear;
  } else if (typeof body.graduationYear === 'string' && body.graduationYear.trim()) {
    const parsed = Number(body.graduationYear);
    if (!Number.isNaN(parsed)) allowedUpdates.graduation_year = parsed;
  }
  if (typeof body.jobRole === 'string') {
    allowedUpdates.job_role = body.jobRole.trim();
  }

  const db = new DatabaseService(c.env);
  if (body.consents !== undefined) {
    const parsed = ConsentChoicesSchema.safeParse(body.consents);
    if (!parsed.success) return c.json({ success: false, error: 'Invalid consent choices' }, 400);
    const participant = await db.confirmations().forEmail(user.email, c.env.EDITION_SLUG || '2026');
    if ((participant as any)?.age_category === 'minor' && (parsed.data.career_opportunities || parsed.data.study_abroad_partners)) {
      return c.json({ success: false, error: 'Optional sharing is not available for players under 18.' }, 403);
    }
  }

  const updated = await db.updateProfile(user.id, allowedUpdates, user.email);

  if (body.consents !== undefined) {
    const parsed = ConsentChoicesSchema.parse(body.consents);
    await db.recordConsentEvents(consentEvents(user.email, c.env.EDITION_SLUG || '2026', parsed, 'self_web', await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT), user.id));
    invalidateLeaderboardCache();
  }

  return c.json({
    success: true,
    message: 'Profile updated successfully',
    profile: updated,
  });
});
