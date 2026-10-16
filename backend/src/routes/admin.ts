import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { timingSafeEqual } from '../utils/crypto.ts';
import { parseToTimestamptz } from '../utils/timezone.ts';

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
    'event_date',
    'duration_hours',
    'registration_fee',
    'fee_unit',
    'min_team_size',
    'max_team_size',
    'total_prize_pool',
    'prize_status',
    'time_status',
    'start_at',
    'end_at',
    'registration_open_at',
    'registration_close_at',
    'submission_deadline',
  ];

  const timestampFields = new Set([
    'start_at',
    'end_at',
    'registration_open_at',
    'registration_close_at',
    'submission_deadline',
  ]);

  const filteredUpdates: Record<string, unknown> = {};
  for (const key of allowedUpdates) {
    if (key in body) {
      const val = body[key];
      if (key === 'event_date') {
        const dStr = String(val).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr) || isNaN(new Date(`${dStr}T12:00:00Z`).getTime())) {
          return c.json({ success: false, error: 'Invalid event_date: must be a valid calendar date in YYYY-MM-DD format.' }, 400);
        }
        filteredUpdates[key] = dStr;
      } else if (timestampFields.has(key) && val !== null && val !== undefined && val !== '') {
        try {
          filteredUpdates[key] = parseToTimestamptz(String(val));
        } catch (err: any) {
          return c.json({ success: false, error: err.message }, 400);
        }
      } else if (timestampFields.has(key) && (val === null || val === '')) {
        filteredUpdates[key] = null;
      } else {
        filteredUpdates[key] = val;
      }
    }
  }

  // Verify event-time invariants across current config and incoming updates
  const currentConfig = await db.getEventConfig(editionSlug);
  const nextTimeStatus = 'time_status' in filteredUpdates ? filteredUpdates.time_status : currentConfig.time_status;
  const nextStartAt = 'start_at' in filteredUpdates ? filteredUpdates.start_at : currentConfig.start_at;
  const nextEndAt = 'end_at' in filteredUpdates ? filteredUpdates.end_at : currentConfig.end_at;
  const nextDuration = 'duration_hours' in filteredUpdates ? Number(filteredUpdates.duration_hours) : Number(currentConfig.duration_hours || 24);

  if (nextTimeStatus === 'tba') {
    if (nextStartAt !== null || nextEndAt !== null) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: TBA time status requires both start_at and end_at to be NULL.'
      }, 400);
    }
  } else if (nextTimeStatus === 'confirmed') {
    if (!nextStartAt || !nextEndAt) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: Confirmed time status requires both start_at and end_at timestamps.'
      }, 400);
    }
    const startTime = new Date(String(nextStartAt)).getTime();
    const endTime = new Date(String(nextEndAt)).getTime();
    if (isNaN(startTime) || isNaN(endTime)) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: start_at and end_at must be valid timestamps.'
      }, 400);
    }
    if (endTime <= startTime) {
      return c.json({
        success: false,
        error: 'Invalid event time configuration: end_at must be strictly after start_at.'
      }, 400);
    }
    const diffHours = (endTime - startTime) / (1000 * 60 * 60);
    if (Math.abs(diffHours - nextDuration) > 0.001) {
      return c.json({
        success: false,
        error: `Invalid event time configuration: Interval between start_at and end_at (${diffHours} hours) must exactly match duration_hours (${nextDuration} hours).`
      }, 400);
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
