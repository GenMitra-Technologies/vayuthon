import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { CollegeInputSchema } from '../types/index.ts';

export const collegesRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/colleges
 * Typeahead search for registration form (approved colleges)
 */
collegesRouter.get('/', async (c) => {
  const q = c.req.query('q') || '';
  try {
    const db = new DatabaseService(c.env);
    const colleges = await db.getColleges(q, 'approved');
    return c.json({
      success: true,
      colleges: colleges.map((col: any) => ({
        id: col.id,
        name: col.name,
        city: col.city,
        state: col.state,
        logoUrl: col.logo_url,
        aliases: col.aliases || [],
        sizeCategory: col.size_category,
      })),
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to search colleges' }, 500);
  }
});

/**
 * POST /api/colleges
 * "My college isn't listed" - creates a pending college record
 */
collegesRouter.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = CollegeInputSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.flatten(),
      },
      400
    );
  }

  try {
    const db = new DatabaseService(c.env);
    // Unlisted colleges added by registrants default to 'pending'
    const created = await db.createCollege({
      ...parseResult.data,
      status: 'pending',
    });

    return c.json(
      {
        success: true,
        message: 'College submitted for administrative review and approval.',
        college: created,
      },
      201
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to submit college' }, 500);
  }
});
