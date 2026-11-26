import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminFinanceRouter = new Hono<{ Bindings: Record<string, string> }>();

adminFinanceRouter.get('/coupons', async c => {
  const edition = c.req.query('edition') || c.env.EDITION_SLUG || '2026';
  return c.json({ success: true, coupons: await new DatabaseService(c.env).listDiscountCoupons(edition) });
});
adminFinanceRouter.post('/coupons', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.code !== 'string' || !/^[A-Za-z0-9_-]{3,40}$/.test(body.code.trim()) || !['fixed','percent'].includes(body.discount_type) || !['anyone','email'].includes(body.eligibility)) return c.json({ success: false, error: 'Enter a valid code, discount type, and eligibility.' }, 400);

  // SECURITY FIX: Validate number is finite first
  const value = Number(body.discount_value);
  if (!Number.isFinite(value)) return c.json({ success: false, error: 'Discount value must be a valid number.' }, 400);
  if (value <= 0 || (body.discount_type === 'percent' && value > 100)) return c.json({ success: false, error: 'Discount must be positive; percentage discounts cannot exceed 100%.' }, 400);

  if (body.eligibility === 'email' && (typeof body.eligible_email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.eligible_email))) return c.json({ success: false, error: 'Enter the eligible captain email.' }, 400);

  // SECURITY FIX: Validate maxUses is finite
  const maxUses = body.max_redemptions == null || body.max_redemptions === '' ? null : Number(body.max_redemptions);
  if (maxUses !== null && (!Number.isFinite(maxUses) || !Number.isInteger(maxUses) || maxUses < 1)) return c.json({ success: false, error: 'Maximum redemptions must be a positive whole number.' }, 400);
  if (body.expires_at && Number.isNaN(Date.parse(body.expires_at))) return c.json({ success: false, error: 'Expiry must be a valid date and time.' }, 400);
  const coupon = await new DatabaseService(c.env).saveDiscountCoupon({ edition_slug: body.edition_slug || c.env.EDITION_SLUG || '2026', code: body.code, discount_type: body.discount_type, discount_value: value, eligibility: body.eligibility, eligible_email: body.eligible_email, eligible_team_id: null, max_redemptions: maxUses, starts_at: body.starts_at || null, expires_at: body.expires_at || null, admin_note: typeof body.admin_note === 'string' ? body.admin_note.trim().slice(0, 300) : null }, c.get('user')?.id);
  return c.json({ success: true, coupon }, 201);
});
adminFinanceRouter.patch('/coupons/:id', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.is_active !== 'boolean') return c.json({ success: false, error: 'is_active must be a boolean.' }, 400);
  return c.json({ success: true, coupon: await new DatabaseService(c.env).toggleDiscountCoupon(c.req.param('id'), body.is_active) });
});
adminFinanceRouter.post('/registrations/:id/upgrade-meals', async (c) => {
  try {
    const result = await new DatabaseService(c.env).upgradeRegistrationPlan(c.req.param('id'), c.get('user').id);
    return c.json({ success: true, upgrade: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to upgrade this registration.' }, 400);
  }
});
adminFinanceRouter.post('/registrations/:id/upgrade-meals/cancel', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (typeof body?.paymentOrderId !== 'string' || !body.paymentOrderId.trim()) {
    return c.json({ success: false, error: 'An upgrade payment reference is required.' }, 400);
  }
  try {
    await new DatabaseService(c.env).cancelRegistrationPlanUpgrade(c.req.param('id'), body.paymentOrderId, c.get('user').id);
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to cancel this request.' }, 400);
  }
});
