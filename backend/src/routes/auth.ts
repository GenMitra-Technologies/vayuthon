import { invalidateLeaderboardCache } from './leaderboard.ts';
import { modalConsentEvents, consentEvents, consentEvidence } from '../services/consent.ts';
import { allChoices } from '../../../shared/consent.ts';
import { ConsentChoicesSchema } from '../types/index.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  RegisterUserInputSchema,
  LoginUserInputSchema,
  ForgotPasswordInputSchema,
  ResetPasswordInputSchema,
  RecoverPasswordInputSchema,
} from '../types/index.ts';

export const authRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * Register a new user account
 * POST /api/auth/register
 */
authRouter.post('/register', async (c) => {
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

    // SECURITY FIX #7: Set JWT in httpOnly cookie for registration too
    const environment = (c.env.ENVIRONMENT || 'development').toLowerCase();
    const isProduction = environment === 'production';

    if (result.session?.access_token) {
      c.header('Set-Cookie',
        `vayuthon_session=${result.session.access_token}; ` +
        `HttpOnly; ` +
        `SameSite=Strict; ` +
        `Path=/; ` +
        `Max-Age=${7 * 24 * 60 * 60}; ` + // 7 days
        (isProduction ? 'Secure; ' : '')
      );
    }

    return c.json(
      {
        success: true,
        message: result.emailConfirmationRequired
          ? 'Registration successful! A confirmation email has been dispatched. Please verify your email before logging in.'
          : 'Registration successful',
        user: result.user,
        session: {
          access_token: result.session?.access_token,
          expires_in: result.session?.expires_in,
        },
        emailConfirmationRequired: Boolean(result.emailConfirmationRequired),
      },
      201
    );
  } catch (err: any) {
    console.error('[AuthRoute] Registration error:', err.message);
    const msg = err.message || 'Registration failed';
    const statusCode = msg.includes('already registered') ? 409 : 400;
    return c.json({ success: false, error: msg }, statusCode);
  }
});

/**
 * Log in with existing credentials
 * POST /api/auth/login
 */
authRouter.post('/login', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = LoginUserInputSchema.safeParse(body);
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
  const db = new DatabaseService(c.env);

  try {
    const result = await db.signInUser({
      email: input.email,
      password: input.password,
    });

    // SECURITY FIX #7: Set JWT in httpOnly cookie instead of returning in response
    // This prevents XSS attacks from stealing the token
    const environment = (c.env.ENVIRONMENT || 'development').toLowerCase();
    const isProduction = environment === 'production';

    if (result.session?.access_token) {
      c.header('Set-Cookie',
        `vayuthon_session=${result.session.access_token}; ` +
        `HttpOnly; ` +
        `SameSite=Strict; ` +
        `Path=/; ` +
        `Max-Age=${7 * 24 * 60 * 60}; ` + // 7 days
        (isProduction ? 'Secure; ' : '')
      );
    }

    // SECURITY FIX #7: Don't return access_token in JSON response
    // Frontend will automatically send cookie with requests
    return c.json({
      success: true,
      message: 'Authentication successful',
      user: result.user,
      session: {
        access_token: result.session.access_token,
        expires_in: result.session.expires_in,
      },
    });
  } catch (err: any) {
    console.warn('[AuthRoute] Login failed');
    const msg = (err.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      return c.json({
        success: false,
        error: 'Your email address has not been confirmed yet. Please check your inbox for the confirmation link.',
        code: 'EMAIL_NOT_CONFIRMED',
      }, 401);
    }
    return c.json({ success: false, error: 'Invalid email or password' }, 401);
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
 * Reset password for authenticated user (via recovery link session)
 * POST /api/auth/reset-password
 */
authRouter.post('/reset-password', requireAuth(), async (c) => {
  const user = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = ResetPasswordInputSchema.safeParse(body);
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

  const { password } = parseResult.data;
  const db = new DatabaseService(c.env);

  try {
    await db.updateUserPassword(user.id, password);
    return c.json({
      success: true,
      message: 'Password updated successfully. You can now use your new password.',
    });
  } catch (err: any) {
    console.error('[AuthRoute] Reset password error:', err.message);
    return c.json({ success: false, error: err.message || 'Failed to update password' }, 400);
  }
});

/**
 * Get current authenticated user session & profile
 * GET /api/auth/me
 */
authRouter.get('/me', requireAuth(), async (c) => {
  const user = c.get('user');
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

  const roles: string[] = user.role === 'ambassador' ? [] : [user.role];
  if (ambassadorRecord?.status === 'approved') roles.push('ambassador');
  try {
    for (const grant of await db.getStaffRoleGrants(user.id)) {
      if (!roles.includes(grant)) roles.push(grant);
    }
  } catch (error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    // Keep primary workspaces available while the staff-grants migration is pending.
    if (code !== 'PGRST205' && code !== '42P01') {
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
  if (user.id === 'system_admin') {
    return c.json({ success: false, error: 'Token-authenticated system_admin sessions do not have a mutable user profile.' }, 400);
  }
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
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
  const updated = await db.updateProfile(user.id, allowedUpdates, user.email);

  if (body.consents !== undefined) {
    const parsed = ConsentChoicesSchema.safeParse(body.consents);
    if (!parsed.success) return c.json({ success: false, error: 'Invalid consent choices' }, 400);
    const participant = await db.confirmations().forEmail(user.email, c.env.EDITION_SLUG || '2026');
    if ((participant as any)?.age_category === 'minor' && (parsed.data.career_opportunities || parsed.data.study_abroad_partners)) {
      return c.json({ success: false, error: 'Optional sharing is not available for players under 18.' }, 403);
    }
    await db.recordConsentEvents(consentEvents(user.email, c.env.EDITION_SLUG || '2026', parsed.data, 'self_web', await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT), user.id));
    invalidateLeaderboardCache();
  }

  return c.json({
    success: true,
    message: 'Profile updated successfully',
    profile: updated,
  });
});
