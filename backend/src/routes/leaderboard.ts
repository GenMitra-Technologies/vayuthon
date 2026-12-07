import { isAuthenticatedAdmin } from '../middleware/auth.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { CollegeProfileNotFoundError } from '../services/database/college-leaderboard.ts';

export const leaderboardRouter = new Hono<{ Bindings: Record<string, string> }>();
leaderboardRouter.use('*', async(c,next)=>{ c.header('Cache-Control','private, no-store'); c.header('Vary','Authorization'); await next(); });

// In-memory cache for fast read performance (2-minute TTL)
let cacheSnapshot: {
  timestamp: number;
  data: Record<string, any>;
} = {
  timestamp: 0,
  data: {},
};

export function invalidateLeaderboardCache() {
  cacheSnapshot = { timestamp: 0, data: {} };
}

/**
 * GET /api/leaderboard
 * Query params: scope (overall|large|small|per_capita|rising|theme), theme, limit, offset, q
 */
leaderboardRouter.get('/', async (c) => {
  const scope = c.req.query('scope') || 'overall';
  const themeSlug = c.req.query('theme');
  const query = c.req.query('q') || '';
  const isAdmin = await isAuthenticatedAdmin(c);

  try {
    const db = new DatabaseService(c.env);
    const config = await db.getLeaderboardConfig();

    // Server-side enforcement: in recognition mode, public limit is strictly capped to 10
    const maxLimit = !isAdmin && config.publicDisplayMode === 'recognition' ? 10 : 100;
    const requestedLimit = parseInt(c.req.query('limit') || (config.publicDisplayMode === 'recognition' ? '10' : '50'), 10);
    const limit = Math.min(maxLimit, Math.max(1, isNaN(requestedLimit) ? 10 : requestedLimit));
    const offset = Math.max(0, parseInt(c.req.query('offset') || '0', 10));

    const cacheKey = `${scope}_${themeSlug || ''}_${limit}_${offset}_${query}_${isAdmin ? 'admin' : 'pub'}`;
    const now = Date.now();
    if (now - cacheSnapshot.timestamp < 120000 && cacheSnapshot.data[cacheKey]) {
      c.header('X-Cache', 'HIT');
      return c.json(cacheSnapshot.data[cacheKey]);
    }

    const result = await db.getLeaderboardRankings({
      scope,
      themeSlug,
      limit,
      offset,
      query,
      isAdmin,
    });

    // Store in cache
    cacheSnapshot.data[cacheKey] = result;
    cacheSnapshot.timestamp = now;
    c.header('X-Cache', 'MISS');
    c.header('Cache-Control', 'private, no-store');
    c.header('Vary', 'Authorization');

    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to fetch leaderboard' }, 500);
  }
});

/**
 * GET /api/leaderboard/college/:id
 * Detailed stats, rank in each scope, and theme breakdown
 */
leaderboardRouter.get('/college/:id', async (c) => {
  const id = c.req.param('id');
  if (!id) return c.json({ success: false, error: 'College ID is required' }, 400);

  const isAdmin = await isAuthenticatedAdmin(c);

  try {
    const db = new DatabaseService(c.env);
    const details = await db.getLeaderboardCollegeDetail(id, isAdmin);
    return c.json({ success: true, details, detail: details });
  } catch (err) {
    if (err instanceof CollegeProfileNotFoundError) return c.json({ success: false, error: err.message }, 404);
    return c.json({ success: false, error: 'Could not load the college profile. Please try again.' }, 503);
  }
});

/**
 * GET /api/leaderboard/config
 * Public read-only leaderboard configuration
 */
leaderboardRouter.get('/config', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const config = await db.getLeaderboardConfig();
    return c.json({ success: true, config });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to fetch config' }, 500);
  }
});
