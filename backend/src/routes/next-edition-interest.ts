import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { z } from 'zod';
import { normalizeNextEditionMobile } from '../../../shared/next-edition-mobile.ts';

type Bindings = Record<string, string>;
const table = 'next_edition_interest';
const pageSize = 25;
const consentNoticeVersion = 'next-edition-registration-v2';
const optIn = z.object({
  email: z.string().trim().max(254).email().transform(value => value.toLowerCase()),
  mobileNumber: z.string().transform((value, ctx) => {
    const mobile = normalizeNextEditionMobile(value);
    if (mobile) return mobile;
    ctx.addIssue({ code: 'custom', message: 'Enter a valid mobile number.' });
    return z.NEVER;
  }),
  consentToContact: z.literal(true),
}).strict();

function database(env: Bindings) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Interest list storage unavailable');
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export const nextEditionInterestRouter = new Hono<{ Bindings: Bindings }>();
export const adminNextEditionInterestRouter = new Hono<{ Bindings: Bindings }>();

nextEditionInterestRouter.post('/', async (c) => {
  c.header('Cache-Control', 'no-store');
  const input = optIn.safeParse(await c.req.json().catch(() => null));
  if (!input.success) {
    return c.json({ success: false, error: 'Enter a valid email address and mobile number, and agree to next-edition contact.' }, 400);
  }
  const afterEdition = c.env.EDITION_SLUG || '2026';
  try {
    const { error } = await database(c.env).from(table).upsert({
      after_edition_slug: afterEdition,
      email: input.data.email,
      mobile_number: input.data.mobileNumber,
      consent_notice_version: consentNoticeVersion,
    }, { onConflict: 'after_edition_slug,email', ignoreDuplicates: true });
    if (error) {
      console.warn('[NextEditionInterest] Save failed', error.code);
      throw new Error('Save failed');
    }
    // No membership lookup and no different response for repeat requests.
    return c.json({ success: true });
  } catch {
    return c.json({ success: false, error: 'We couldn’t save your interest right now. Try again later.' }, 503);
  }
});

// The parent /api/admin router requires admin or super_admin access.
adminNextEditionInterestRouter.get('/next-edition-interest', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  if (!user || user.impersonation || user.id === 'system_admin') {
    return c.json({ success: false, error: 'Sign in directly as an administrator.' }, 403);
  }
  const page = z.coerce.number().int().min(1).max(10_000).safeParse(c.req.query('page') ?? '1');
  if (!page.success) return c.json({ success: false, error: 'Invalid page.' }, 400);
  const offset = (page.data - 1) * pageSize;
  try {
    const { data, error } = await database(c.env).from(table)
      .select('after_edition_slug,email,mobile_number,created_at')
      .order('created_at', { ascending: false })
      .order('after_edition_slug')
      .order('email')
      .range(offset, offset + pageSize);
    if (error || !data) {
      console.warn('[NextEditionInterest] Read failed', error?.code);
      throw new Error('Read failed');
    }
    return c.json({
      success: true,
      entries: data.slice(0, pageSize).map(row => ({ email: row.email, mobileNumber: row.mobile_number, joinedAt: row.created_at, afterEdition: row.after_edition_slug })),
      hasMore: data.length > pageSize,
    });
  } catch {
    return c.json({ success: false, error: 'Couldn’t load next-edition interest. Try again.' }, 503);
  }
});
