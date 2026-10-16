import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { timingSafeEqual } from '../utils/crypto.ts';

export const adminRouter = new Hono<{ Bindings: Record<string, string> }>();

// Strict Bearer Auth middleware for admin endpoints
adminRouter.use('*', async (c, next) => {
  const expectedToken = c.env.ADMIN_API_TOKEN;
  if (
    !expectedToken ||
    expectedToken.trim().length < 32 ||
    expectedToken.toLowerCase().includes('placeholder') ||
    expectedToken.toLowerCase().includes('changeme')
  ) {
    console.error('CRITICAL: ADMIN_API_TOKEN is unconfigured or insecure (< 32 characters or default placeholder). Admin endpoints failing closed.');
    return c.json({ success: false, error: 'Server misconfiguration: Admin authentication credential is not configured or insecure (< 32 characters).' }, 500);
  }

  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ success: false, error: 'Unauthorized: Missing Bearer token in Authorization header' }, 401);
  }

  const token = authHeader.substring(7).trim();
  if (!timingSafeEqual(token, expectedToken)) {
    return c.json({ success: false, error: 'Forbidden: Invalid admin token' }, 403);
  }

  await next();
});

/**
 * List all registrations with participant breakdowns
 */
adminRouter.get('/registrations', async (c) => {
  const db = new DatabaseService(c.env);
  const teams = await db.listRegistrations();

  return c.json({
    success: true,
    totalTeams: teams.length,
    teams: teams.map((t: any) => ({
      id: t.id,
      teamName: t.team_name,
      problemStatement: t.problem_statement_title,
      medium: t.solution_medium,
      captain: {
        name: t.captain_name,
        email: t.captain_email,
        phone: t.captain_phone,
      },
      status: t.status,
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
          }
        : null,
      createdAt: t.created_at,
    })),
  });
});

/**
 * Update operational event settings
 */
adminRouter.patch('/config', async (c) => {
  const body = await c.req.json();
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  const allowedUpdates = [
    'status',
    'current_phase',
    'registration_fee',
    'fee_unit',
    'min_team_size',
    'max_team_size',
    'total_prize_pool',
    'prize_status',
    'registration_open_at',
    'registration_close_at',
  ];

  const filteredUpdates: Record<string, unknown> = {};
  for (const key of allowedUpdates) {
    if (key in body) {
      filteredUpdates[key] = body[key];
    }
  }

  const updated = await db.updateConfig(editionSlug, filteredUpdates);

  return c.json({
    success: true,
    message: 'Event configuration updated successfully.',
    config: updated,
  });
});

/**
 * Export participant directory as CSV
 */
adminRouter.get('/export/csv', async (c) => {
  const db = new DatabaseService(c.env);
  const teams = await db.listRegistrations();

  const rows = [
    ['Team Name', 'Solution Medium', 'Team Status', 'Member Name', 'Member Email', 'Member Phone', 'College', 'Degree', 'Grad Year', 'Is Captain'].join(','),
  ];

  for (const team of teams as any[]) {
    for (const p of team.participants || []) {
      rows.push([
        `"${team.team_name.replace(/"/g, '""')}"`,
        `"${team.solution_medium}"`,
        `"${team.status}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.email}"`,
        `"${p.phone}"`,
        `"${(p.college || '').replace(/"/g, '""')}"`,
        `"${(p.degree || '').replace(/"/g, '""')}"`,
        p.graduation_year,
        p.is_captain ? 'YES' : 'NO',
      ].join(','));
    }
  }

  return c.text(rows.join('\n'), 200, {
    'Content-Type': 'text/csv; charset=UTF-8',
    'Content-Disposition': 'attachment; filename="vayuthon_v2_participants.csv"',
  });
});
