import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { AssignAwardInputSchema, AwardCategoryInputSchema, RevokeRegistrationSchema } from '../types/index.ts';
import { invalidateLeaderboardCache } from './leaderboard.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminCollegeRankingsRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/admin/leaderboard/config
 * Read leaderboard configuration
 */
adminCollegeRankingsRouter.get('/leaderboard/config', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const config = await db.getLeaderboardConfig();
    return c.json({ success: true, config });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/leaderboard/config
 * Update point weights, threshold, or freeze status
 */
adminCollegeRankingsRouter.patch('/leaderboard/config', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const updated = await db.updateLeaderboardConfig(body, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, config: updated, message: 'Leaderboard configuration updated successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/leaderboard/snapshot
 * Trigger daily or weekly snapshot
 */
adminCollegeRankingsRouter.post('/leaderboard/snapshot', async (c) => {
  const snapshotType = c.req.query('type') as any || 'daily';
  try {
    const db = new DatabaseService(c.env);
    const res = await db.createLeaderboardSnapshot(snapshotType);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/leaderboard/registrations/:id/revoke
 * Revoke participant registration with audit reason
 */
adminCollegeRankingsRouter.post('/leaderboard/registrations/:id/revoke', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = RevokeRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Reason required (at least 3 characters)' }, 400);
    }
    const db = new DatabaseService(c.env);
    const res = await db.revokeParticipantRegistration(id, parsed.data.reason, actorId);
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/leaderboard/registrations/:id/restore
 * Restore revoked participant registration
 */
adminCollegeRankingsRouter.post('/leaderboard/registrations/:id/restore', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json().catch(() => ({}));
    const reason = body.reason || 'Restored by administrator';
    const db = new DatabaseService(c.env);
    const res = await db.restoreParticipantRegistration(id, reason, actorId);
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/leaderboard/audit
 * Fetch leaderboard audit logs
 */
adminCollegeRankingsRouter.get('/leaderboard/audit', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const logs = await db.getLeaderboardAuditLogs(100);
    return c.json({ success: true, logs });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/export
 * Export current rankings as CSV
 */
adminCollegeRankingsRouter.get('/leaderboard/export', async (c) => {
  const scope = c.req.query('scope') || 'overall';
  try {
    const db = new DatabaseService(c.env);
    const result = await db.getLeaderboardRankings({ scope, limit: 1000 });
    const rows = result.rankings || [];

    const headers = ['Rank', 'College Name', 'City', 'State', 'Size Category', 'Student Strength', 'Verified Builders', 'Idea Submissions', 'Confirmed Attendances', 'Score', 'Per Capita'];
    const csvLines = [headers.join(',')];

    for (const r of rows) {
      csvLines.push(
        [
          r.rank,
          `"${(r.college_name || '').replace(/"/g, '""')}"`,
          `"${(r.city || '').replace(/"/g, '""')}"`,
          `"${(r.state || '').replace(/"/g, '""')}"`,
          r.size_category,
          r.student_strength || '',
          r.verified_participants,
          r.idea_submissions,
          r.confirmed_attendances,
          r.score,
          r.per_capita || '',
        ].join(',')
      );
    }

    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="leaderboard-${scope}-${new Date().toISOString().split('T')[0]}.csv"`);
    return c.text(csvLines.join('\n'));
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/weekly-social
 * Generate top 10 per scope as JSON and formatted CSV for weekly social media posts
 */
adminCollegeRankingsRouter.get('/leaderboard/weekly-social', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const scopes = ['overall', 'large', 'small', 'per_capita', 'rising'];
    const summary: Record<string, any[]> = {};

    for (const sc of scopes) {
      const res = await db.getLeaderboardRankings({ scope: sc, limit: 10 });
      summary[sc] = (res.rankings || []).map((r) => ({
        rank: r.rank,
        collegeName: r.college_name,
        city: r.city,
        score: r.score,
        verifiedBuilders: r.verified_participants,
        perCapita: r.per_capita,
        delta24h: r.rank_change_24h,
        delta7d: r.rank_change_7d,
      }));
    }

    // Format plain text social summary
    let postText = `🏆 VAYUTHON 2026 // COLLEGE VS COLLEGE LEADERBOARD 🏆\nDate: ${new Date().toLocaleDateString('en-IN')}\n\n`;
    postText += `--- TOP 10 OVERALL COLLEGES ---\n`;
    (summary.overall || []).forEach((r) => {
      postText += `#${r.rank} ${r.collegeName} (${r.city || 'AP'}) — ${r.score} pts (${r.verifiedBuilders} builders)\n`;
    });

    postText += `\n--- TOP RISING COLLEGES (7-DAY GAIN) ---\n`;
    (summary.rising || []).forEach((r) => {
      postText += `#${r.rank} ${r.collegeName} — ${r.score} pts\n`;
    });

    return c.json({
      success: true,
      generatedAt: new Date().toISOString(),
      top10ByScope: summary,
      socialPostText: postText,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/leaderboard/internal
 * Confidential full ranking view across all colleges (ADMIN ONLY - NEVER PUBLIC)
 */
adminCollegeRankingsRouter.get('/leaderboard/internal', async (c) => {
  const scope = c.req.query('scope') || 'overall';
  const query = c.req.query('q') || '';
  try {
    const db = new DatabaseService(c.env);
    const result = await db.getLeaderboardRankings({
      scope,
      query,
      limit: 500,
      offset: 0,
      isAdmin: true, // Bypass recognition mode cap
    });
    return c.json({
      ...result,
      notice: 'CONFIDENTIAL: Internal Administrative Analytics Only — Do Not Share or Publish Publicly.',
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Awards Management Routes
 */
adminCollegeRankingsRouter.get('/awards/categories', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const categories = await db.getAwardCategories();
    return c.json({ success: true, categories });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.post('/awards/categories', async (c) => {
  try {
    const body = await c.req.json();
    const parsed = AwardCategoryInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const created = await db.createAwardCategory(parsed.data);
    return c.json({ success: true, category: created }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.patch('/awards/categories/:id', async (c) => {
  const id = c.req.param('id');
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const updated = await db.updateAwardCategory(id, body);
    return c.json({ success: true, category: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.delete('/awards/categories/:id', async (c) => {
  const id = c.req.param('id');
  try {
    const db = new DatabaseService(c.env);
    await db.deleteAwardCategory(id);
    return c.json({ success: true, message: 'Category deleted' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.get('/awards', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const awards = await db.getAwards(false); // list both published & drafts
    return c.json({ success: true, awards });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.post('/awards/assign', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = AssignAwardInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const assigned = await db.assignAward({ ...parsed.data, actorId });
    return c.json({ success: true, award: assigned }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.post('/awards/publish', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = (await c.req.json().catch(() => ({}))) as any;
    const db = new DatabaseService(c.env);
    await db.publishAwards(body.categoryIds, actorId);
    return c.json({ success: true, message: 'Awards published successfully to the public portal!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegeRankingsRouter.get('/awards/coverage', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const coverage: any = await db.getAwardsCoverage();
    const normalizedCoverage = {
      ...coverage,
      total_colleges: coverage.totalCount ?? coverage.total_colleges ?? 0,
      covered_colleges: coverage.coveredColleges ?? coverage.covered_colleges ?? [],
      uncovered_colleges: coverage.uncoveredColleges ?? coverage.uncovered_colleges ?? [],
    };
    return c.json({ success: true, coverage: normalizedCoverage });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

const handleCalculateAutoAwards = async (c: any) => {
  try {
    const db = new DatabaseService(c.env);
    const autoLeaders = await db.calculateAutoAwards();
    return c.json({ success: true, results: autoLeaders, autoLeaders });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
};

adminCollegeRankingsRouter.post('/awards/calculate-auto', handleCalculateAutoAwards);
adminCollegeRankingsRouter.get('/awards/calculate-auto', handleCalculateAutoAwards);
adminCollegeRankingsRouter.get('/awards/auto-leaders', handleCalculateAutoAwards);

/**
 * Weekly Coordinator Digest Generator
 * Formats individual emails/summaries containing ONLY their own numbers, zero peer ranks.
 */
adminCollegeRankingsRouter.get('/leaderboard/coordinator-summaries', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const colleges = (await db.getColleges('', 'approved')) as any[];
    const summaries: any[] = [];

    for (const col of colleges) {
      if (col.coordinator_email) {
        try {
          const dash = await db.getCollegePrivateDashboard(col.coordinator_email);
          summaries.push({
            collegeId: col.id,
            collegeName: col.name,
            coordinatorName: col.coordinator_name || 'Institution SPOC',
            coordinatorEmail: col.coordinator_email || null,
            verifiedParticipants: dash.metrics.verifiedParticipants,
            registeredTeams: dash.metrics.registeredTeams,
            milestoneTarget: dash.metrics.milestoneTarget,
            milestoneProgressPercent: dash.metrics.milestoneProgressPercent,
            leadingAwardsCount: dash.leadingAwards.length,
            dashboardUrl: '/college-portal',
          });
        } catch (e) {}
      }
    }

    return c.json({
      success: true,
      count: summaries.length,
      summaries,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
