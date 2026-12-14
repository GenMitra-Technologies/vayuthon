import { readActiveWaitlistCount } from '../services/admin-waitlist-queue.ts';
import { APP_TIMEZONE } from '../utils/timezone.ts';
import { Hono } from 'hono';
import { UpdateSquadTableSchema } from '../types/index.ts';
import { DatabaseService } from '../services/supabase.ts';
import { csvCell } from '../utils/csv.ts';

// Mounted after the admin router's shared auth middleware.
export const adminRosterRouter = new Hono<{ Bindings: Record<string, string> }>();

adminRosterRouter.post('/squads/:id/access-session', async (c) => {
  const admin = c.get('user');
  if (admin.role !== 'super_admin') return c.json({ success: false, error: 'Super administrator access is required.' }, 403);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 8 || reason.length > 500) return c.json({ success: false, error: 'Enter a troubleshooting reason (8 to 500 characters).' }, 400);
  const db = new DatabaseService(c.env);
  const team = await db.getTeamById(c.req.param('id'));
  if (!team || team.edition_slug !== (c.env.EDITION_SLUG || '2026')) return c.json({ success: false, error: 'Squad not found.' }, 404);
  try {
    const session = await db.createSquadImpersonation(team.id, admin, reason);
    return c.json({ success: true, ...session, team: { id: team.id, teamName: team.team_name } });
  } catch (error: any) {
    console.error('[AdminSquadAccess] Could not create access session:', error?.message || error);
    return c.json({ success: false, error: 'Could not start squad access. Apply the latest database migration and retry.' }, 503);
  }
});

adminRosterRouter.post('/squad-access/:sessionId/end', async (c) => {
  const admin = c.get('user');
  if (admin.role !== 'super_admin') return c.json({ success: false, error: 'Super administrator access is required.' }, 403);
  try {
    await new DatabaseService(c.env).endSquadImpersonation(c.req.param('sessionId'), admin.id);
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'Could not end squad access.' }, 503);
  }
});

adminRosterRouter.post('/squad-access/end-current', async (c) => {
  const admin = c.get('user');
  if (admin.role !== 'super_admin') return c.json({ success: false, error: 'Super administrator access is required.' }, 403);
  const body: { sessionId?: string } = await c.req.json<{ sessionId?: string }>().catch(() => ({}));
  if (typeof body.sessionId !== 'string') return c.json({ success: false, error: 'Session ID is required.' }, 400);
  await new DatabaseService(c.env).endSquadImpersonation(body.sessionId, admin.id);
  return c.json({ success: true });
});

function getPendingUpgrade(payments?: { upgrade_for_plan?: string; status: string; amount: number; order_id: string }[]) {
  const payment = payments?.find((item) =>
    item.upgrade_for_plan === 'team_pass_meals' && ['created', 'processing'].includes(item.status),
  );
  return payment ? { balanceDue: payment.amount, paymentOrderId: payment.order_id } : null;
}

function getRecordedPlan(team: { registration_plan?: string | null; registration_plan_id?: string | null; payments?: Array<{ registration_plan?: string | null }> }) {
  return team.registration_plan
    || (['team_pass', 'team_pass_meals'].includes(team.registration_plan_id || '') ? team.registration_plan_id : null)
    || team.payments?.find((payment) => payment.registration_plan)?.registration_plan
    || null;
}

/**
 * List all registrations with participant breakdowns
 */
adminRosterRouter.get('/registrations', async (c) => {
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  c.header('Cache-Control', 'no-store');
  if (c.req.query('view') === 'overview') {
    const [registrationRows, accommodationPending, ambassadorPending, waitlistActive] = await Promise.all([
      db.listRegistrations(edition, 'overview'),
      db.accommodation.countPending(edition).catch(() => null),
      db.countPendingAmbassadorApplications(edition).catch(() => null),
      readActiveWaitlistCount(db, edition).catch(() => null),
    ]);
    const teams = registrationRows.map((team) => ({
      id: team.id,
      teamName: team.team_name,
      captain: { name: team.captain_name },
      medium: team.solution_medium,
      status: team.status,
      createdAt: team.created_at,
      participantCount: team.participants?.[0]?.count ?? team.participants?.length ?? 0,
      confirmed: ['confirmed', 'checked_in'].includes(team.status)
        || team.payments?.some((payment: { status: string }) => ['success', 'paid', 'captured'].includes(payment.status)),
    }));
    return c.json({
      success: true,
      teams: teams.slice(0, 4),
      summary: {
        totalSquads: teams.length,
        totalBuilders: teams.reduce((total, team) => total + team.participantCount, 0),
        hardwareHybridCount: teams.filter((team) => ['hardware', 'hybrid'].includes(team.medium)).length,
        softwareCount: teams.filter((team) => team.medium === 'software').length,
        confirmedCount: teams.filter((team) => team.confirmed).length,
      },
      requestCounts: { accommodationPending, ambassadorPending, waitlistActive },
    });
  }
  const [teams, config] = await Promise.all([
    db.listRegistrations(edition),
    db.getEventConfig(edition).catch(() => null),
  ]);
  const start = typeof config?.start_at === 'string' ? Date.parse(config.start_at) : NaN;
  const eventStartDay = Number.isFinite(start)
    ? new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(start)
    : typeof config?.event_date === 'string' ? config.event_date : null;

  return c.json({
    success: true,
    eventStartDay,
    totalTeams: teams.length,
    teams: teams.map((t: any) => ({
      id: t.id,
      publicId: t.public_id || null,
      teamName: t.team_name,
      tableNumber: t.table_number || null,
      captainName: t.captain_name,
      problemStatement: t.problem_statement_title,
      medium: t.solution_medium,
      captain: {
        name: t.captain_name,
        email: t.captain_email,
        phone: t.captain_phone,
        userId: t.captain_user_id || null,
      },
      status: t.status,
      utmSource: t.utm_source || null,
      utmMedium: t.utm_medium || null,
      utmCampaign: t.utm_campaign || null,
      utmTerm: t.utm_term || null,
      utmContent: t.utm_content || null,
      initialReferrer: t.initial_referrer || null,
      landingPath: t.landing_path || null,
      referredByCode: t.referred_by_code || null,
      referrerType: t.referrer_type || null,
      // Older admin-created squads may have the selected plan on their
      // payment row even when the team row was created before the plan RPC
      // migration was applied. Prefer the team value, then recover from the
      // newest payment carrying a plan.
      plan: getRecordedPlan(t),
      originalPrice: t.original_price ?? null,
      amountPaid: t.amount_paid ?? t.payments?.find((payment: any) => payment.status === 'success')?.amount ?? 0,
      couponDiscount: t.coupon_discount ?? 0,
      pendingUpgrade: getPendingUpgrade(t.payments),
      participantCount: t.participants?.length || 0,
      checkedInCount: t.participants?.filter((p: { checked_in_at?: string | null }) => Boolean(p.checked_in_at)).length ?? 0,
      participants: t.participants?.map((p: any) => ({
        userId: p.user_id || null,
        name: p.name,
        email: p.email,
        phone: p.phone,
        college: p.college,
        degree: p.degree,
        graduationYear: p.graduation_year,
        isCaptain: p.is_captain,
      })),
      payment: t.payments?.[0]
        ? {
          orderId: t.payments[0].order_id,
          provider: t.payments[0].provider,
          amount: t.payments[0].amount,
          status: t.payments[0].status,
          plan: getRecordedPlan(t),
        }
        : null,
      assignments: (t.team_staff_assignments || []).map((assignment: any) => ({
        id: assignment.id,
        staffId: assignment.staff_id,
        assignmentType: assignment.assignment_type,
        createdAt: assignment.created_at,
        staff: assignment.staff
          ? { id: assignment.staff.id, fullName: assignment.staff.full_name, email: assignment.staff.email, role: assignment.staff.role }
          : null,
      })),
      evaluations: (t.evaluations || []).map((evaluation: any) => ({
        id: evaluation.id,
        judgeId: evaluation.judge_id,
        roundKind: evaluation.round?.kind || 'legacy',
        totalScore: evaluation.total_score,
        status: evaluation.status,
        updatedAt: evaluation.updated_at,
        judge: evaluation.judge
          ? { id: evaluation.judge.id, fullName: evaluation.judge.full_name, email: evaluation.judge.email }
          : null,
      })),
      createdAt: t.created_at,
    })),
  });
});

/**
 * Export participant directory as CSV
 */
adminRosterRouter.get('/export/csv', async (c) => {
  const db = new DatabaseService(c.env);
  const teams = await db.listRegistrations(c.env.EDITION_SLUG || '2026', 'export');

  const rows = [
    ['Team Name', 'Solution Medium', 'Team Status', 'Member Name', 'Member Email', 'Member Phone', 'College', 'Degree', 'Grad Year', 'Is Captain', 'UTM Source', 'UTM Medium', 'UTM Campaign', 'Initial Referrer', 'Referred By Code'].join(','),
  ];

  for (const team of teams as any[]) {
    for (const p of team.participants || []) {
      rows.push([
        team.team_name, team.solution_medium, team.status, p.name, p.email, p.phone,
        p.college, p.degree, p.graduation_year, p.is_captain ? 'YES' : 'NO',
        team.utm_source, team.utm_medium, team.utm_campaign, team.initial_referrer,
        team.referred_by_code,
      ].map(csvCell).join(','));
    }
  }

  return c.text(rows.join('\n'), 200, {
    'Content-Type': 'text/csv; charset=UTF-8',
    'Content-Disposition': 'attachment; filename="vayuthon_participants.csv"',
    'Cache-Control': 'no-store',
  });
});

/**
 * Export DPDP Act 2023 Compliant Sponsor Talent Directory as CSV
 * Strictly limited to candidates who explicitly provided affirmative consent (share_with_sponsors = true)
 * GET /api/admin/export/sponsor-talent/csv
 */
adminRosterRouter.get('/export/sponsor-talent/csv', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.req.query('editionSlug') || undefined;
  const csvContent = await db.exportSponsorTalentDirectory(editionSlug);

  return c.text(csvContent, 200, {
    'Content-Type': 'text/csv; charset=UTF-8',
    'Content-Disposition': 'attachment; filename="vayuthon_2026_talent_directory.csv"',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
});

/** Assign an individual mentor or jury member to a squad. */
adminRosterRouter.post('/assignments', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const assignmentType = body.assignmentType;
  if (typeof body.teamId !== 'string' || (typeof body.staffId !== 'string' && typeof body.staffEmail !== 'string') || !['mentor', 'jury'].includes(assignmentType)) {
    return c.json({ success: false, error: 'teamId, staffId (or staffEmail), and assignmentType (mentor or jury) are required.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const profile = typeof body.staffId === 'string'
      ? await db.getProfile(body.staffId)
      : await db.getProfileByEmail(body.staffEmail);
    const expectedRole = assignmentType === 'jury' ? 'judge' : 'mentor';
    if (!profile || profile.role !== expectedRole) {
      return c.json({ success: false, error: `Only a ${expectedRole} account can receive this assignment.` }, 400);
    }
    const assignment = await db.assignStaffToTeam(body.teamId, profile.id, assignmentType, c.get('user').id);
    return c.json({ success: true, assignment });
  } catch (err: any) {
    console.error('[AdminRoute] Error assigning staff:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/** Remove a mentor or jury assignment from a squad. */
adminRosterRouter.delete('/assignments/:teamId/:staffId/:assignmentType', async (c) => {
  const { teamId, staffId, assignmentType } = c.req.param();
  if (!['mentor', 'jury'].includes(assignmentType)) {
    return c.json({ success: false, error: 'assignmentType must be mentor or jury.' }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    await db.removeStaffAssignment(teamId, staffId, assignmentType as 'mentor' | 'jury');
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminRosterRouter.put('/teams/:id/table', async (c) => {
  const parsed = UpdateSquadTableSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ success: false, error: 'Enter a table number of up to 50 characters.' }, 400);

  const db = new DatabaseService(c.env);
  try {
    const result = await db.updateSquadTable(
      c.env.EDITION_SLUG || '2026',
      c.req.param('id'),
      parsed.data.tableNumber || null,
      parsed.data.allowDuplicate === true,
    );
    if (!result) return c.json({ success: false, error: 'Squad not found in this edition.' }, 404);
    if (result.conflict !== undefined) {
      return c.json({ success: false, conflict: result.conflict }, 409);
    }
    return c.json({ success: true, tableNumber: result.tableNumber });
  } catch (error) {
    console.error('[AdminRoute] Error updating squad table:', error);
    return c.json({ success: false, error: 'Could not save the table assignment.' }, 500);
  }
});
