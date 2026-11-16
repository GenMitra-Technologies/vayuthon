import { Hono } from 'hono';
import { PageViewInputSchema } from '../types/index.ts';
import { DatabaseService } from '../services/supabase.ts';

export const analyticsRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * Record a lightweight, privacy-preserving pageview or live stream view.
 * POST /api/analytics/pageview
 */
analyticsRouter.post('/pageview', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    // If sent via navigator.sendBeacon with text/plain, try text parse
    try {
      const raw = await c.req.text();
      body = JSON.parse(raw);
    } catch {
      return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
    }
  }

  const parseResult = PageViewInputSchema.safeParse(body);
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

  const input = parseResult.data;
  const db = new DatabaseService(c.env);

  // Infer device from User-Agent header if device was unknown
  let device: 'mobile' | 'desktop' | 'tablet' | 'bot' | 'unknown' = input.device || 'unknown';
  if (!device || device === 'unknown') {
    const ua = (c.req.header('user-agent') || '').toLowerCase();
    if (/bot|crawl|spider|slurp|facebookexternalhit|bingbot|googlebot/i.test(ua)) {
      device = 'bot';
    } else if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) {
      device = 'tablet';
    } else if (/mobile|iphone|ipod|blackberry|opera mini|iemobile/i.test(ua)) {
      device = 'mobile';
    } else {
      device = 'desktop';
    }
  }

  // Inherit referrer from HTTP headers if missing in payload
  const effectiveReferrer = input.referrer || c.req.header('referer') || c.req.header('referrer') || undefined;

  const result = await db.recordPageView({
    ...input,
    device,
    referrer: effectiveReferrer,
    editionSlug: c.env.EDITION_SLUG || '2026',
  });

  return c.json({ success: result.success });
});
