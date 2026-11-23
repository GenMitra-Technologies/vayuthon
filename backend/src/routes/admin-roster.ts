import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';
import { csvCell } from '../utils/csv.ts';

// Mounted after the admin router's shared auth middleware.
export const adminRosterRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * List all registrations with participant breakdowns
 */
adminRosterRouter.get('/registrations', async (c) => {
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  c.header('Cache-Control', 'no-store');
  if (c.req.query('view') === 'overview') {
    const teams = (await db.listRegistrations(edition, 'overview')).map((team) => ({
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
    });
  }
  const teams = await db.listRegistrations(edition);

  return c.json({
    success: true,
    totalTeams: teams.length,
    teams: teams.map((t: any) => ({
      id: t.id,
      teamName: t.team_name,
      tableNumber: t.table_number || null,
      captainName: t.captain_name,
      problemStatement: t.problem_statement_title,
      medium: t.solution_medium,
      captain: {
        name: t.captain_name,
        email: t.captain_email,
        phone: t.captain_phone,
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
      plan: t.registration_plan || null,
      originalPrice: t.original_price ?? null,
      amountPaid: t.amount_paid ?? t.payments?.find((payment: any) => payment.status === 'success')?.amount ?? 0,
      couponDiscount: t.coupon_discount ?? 0,
      participantCount: t.participants?.length || 0,
      participants: t.participants?.map((p: any) => ({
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
          plan: t.payments[0].registration_plan || t.registration_plan || null,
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
 * List all users with role assignments
 * GET /api/admin/users
 */
adminRosterRouter.get('/users', requireAuth(['super_admin']), async (c) => {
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
