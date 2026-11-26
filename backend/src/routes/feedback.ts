import { Hono } from 'hono';
import { z } from 'zod/v4';
import { DatabaseService } from '../services/supabase.ts';

export const feedbackRouter = new Hono<{ Bindings: Record<string, string> }>();
const feedbackSchema = z.object({ name: z.string().max(100).optional(), email: z.string().email().optional().or(z.literal('')), rating: z.number().int().min(1).max(5), feedback: z.string().min(3).max(1500) });

feedbackRouter.get('/:token', async (c) => {
  const db = new DatabaseService(c.env); const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  if (!config.project_feedback_enabled) return c.json({ success: false, error: 'Project feedback is not open.' }, 403);
  const team = await db.getFeedbackTeam(c.req.param('token'));
  if (!team) return c.json({ success: false, error: 'Project was not found.' }, 404);
  return c.json({ success: true, project: { teamName: team.team_name, problemStatement: team.problem_statement_title, medium: team.solution_medium } });
});

feedbackRouter.post('/:token', async (c) => {
  const input = feedbackSchema.safeParse(await c.req.json());
  if (!input.success) return c.json({ success: false, error: 'Provide a rating and concise feedback.' }, 400);
  const db = new DatabaseService(c.env); const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  if (!config.project_feedback_enabled) return c.json({ success: false, error: 'Project feedback is not open.' }, 403);
  const team = await db.getFeedbackTeam(c.req.param('token'));
  if (!team) return c.json({ success: false, error: 'Project was not found.' }, 404);
  await db.recordProjectFeedback({ teamId: team.id, editionSlug: team.edition_slug, name: input.data.name, email: input.data.email || undefined, rating: input.data.rating, feedback: input.data.feedback });
  return c.json({ success: true, message: 'Feedback shared. Thank you!' }, 201);
});
