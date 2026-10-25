import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';

export const mentorRouter = new Hono<{ Bindings: Record<string, string> }>();

// Mentor endpoints accessible by mentor, coordinator, and admin roles
mentorRouter.use('*', requireAuth(['mentor', 'coordinator', 'admin']));

/**
 * List all squads with problem statement and deliverables for mentor guidance
 * GET /api/mentor/teams
 */
mentorRouter.get('/teams', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    if (c.req.query('summary') === 'true') {
      const teamIds = await db.listAssignedTeamIds(user.id, 'mentor');
      return c.json({ success: true, totalTeams: teamIds.length, teams: [] });
    }
    const teams = await db.listTeamsForMentor(user.id);
    return c.json({
      success: true,
      totalTeams: teams.length,
      teams: teams.map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatement: t.problem_statement_title,
        medium: t.solution_medium,
        status: t.status,
        hardwareDetails: t.hardware_details,
        captainName: t.captain_name,
        captainEmail: t.captain_email,
        participantCount: t.participants?.length || 0,
        participants: t.participants?.map((p: any) => ({
          name: p.name,
          email: p.email,
          college: p.college,
          isCaptain: p.is_captain,
        })) || [],
        submission: t.submissions?.[0] || null,
      })),
    });
  } catch (err: any) {
    console.error('[MentorRoute] Error listing teams:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});
