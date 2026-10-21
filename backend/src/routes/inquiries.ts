import { Hono } from 'hono';
import { PublicInquiryInputSchema } from '../types/index.ts';
import { DatabaseService } from '../services/supabase.ts';

export const inquiriesRouter = new Hono<{ Bindings: Record<string, string> }>();

inquiriesRouter.post('/', async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = PublicInquiryInputSchema.safeParse(payload);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }

  const db = new DatabaseService(c.env);
  const inquiry = await db.createPublicInquiry(c.env.EDITION_SLUG || '2026', parsed.data);
  return c.json({
    success: true,
    inquiryId: inquiry.id,
    message: 'Your enquiry was delivered to the VAYUTHON team.',
  }, 201);
});
