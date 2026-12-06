import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { UpdateRedemptionConfigSchema } from '../types/index.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminEventOperationsRouter = new Hono<{ Bindings: Record<string, string> }>();

adminEventOperationsRouter.get('/visitors', async (c) => {
  try {
    const visitors = await new DatabaseService(c.env).listVisitors(c.env.EDITION_SLUG || '2026');
    const paidVisitors = visitors.filter((visitor: any) => visitor.payment_status === 'paid');
    const amountFor = (method?: 'cash' | 'upi') => paidVisitors
      .filter((visitor: any) => !method || visitor.payment_method === method)
      .reduce((total: number, visitor: any) => total + Number(visitor.fee || 0), 0);

    return c.json({
      success: true,
      visitors: visitors.map((visitor: any) => ({
        id: visitor.id,
        publicId: visitor.public_id,
        fullName: visitor.full_name,
        phone: visitor.phone,
        email: visitor.email,
        organization: visitor.organization,
        purpose: visitor.purpose,
        fee: Number(visitor.fee || 0),
        paymentStatus: visitor.payment_status,
        paymentMethod: visitor.payment_method,
        paymentReference: visitor.payment_reference,
        checkedInAt: visitor.checked_in_at,
      })),
      summary: {
        totalVisitors: visitors.length,
        paidVisitors: paidVisitors.length,
        cashAmount: amountFor('cash'),
        upiAmount: amountFor('upi'),
        totalCollected: amountFor(),
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load the visitor register.' }, 500);
  }
});

/**
 * GET /api/admin/redemptions/stats
 * Get overall meal and swag redemption breakdown
 */
adminEventOperationsRouter.get('/redemptions/stats', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const stats = await db.getRedemptionStats(editionSlug);
    return c.json({ success: true, stats, ...stats });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/redemptions/config
 * Get configurable redemption items
 */
adminEventOperationsRouter.get('/redemptions/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const items = await db.getRedemptionItems(editionSlug, { strict: true });
    return c.json({ success: true, items });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PUT/POST/PATCH /api/admin/redemptions/config
 * Update configurable redemption items (add/remove meals, change allowances, toggle active)
 */
const handleUpdateRedemptionsConfig = async (c: any) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = UpdateRedemptionConfigSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const updated = await db.updateRedemptionItems(editionSlug, parsed.data.items);
    return c.json({ success: true, items: updated, message: 'Redemption items configuration updated successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

adminEventOperationsRouter.put('/redemptions/config', handleUpdateRedemptionsConfig);
adminEventOperationsRouter.post('/redemptions/config', handleUpdateRedemptionsConfig);
adminEventOperationsRouter.patch('/redemptions/config', handleUpdateRedemptionsConfig);
