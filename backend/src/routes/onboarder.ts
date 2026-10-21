import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

export const onboarderRouter = new Hono<{ Bindings: Record<string, string> }>();

// Onboarders provision captain access and confirm cash they physically receive.
// The captain completes their own squad roster and authorization after sign-in.
onboarderRouter.use('*', requireAuth(['onboarder', 'admin']));

onboarderRouter.get('/config', async (c) => {
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');

  return c.json({
    success: true,
    spotRegistration: {
      enabled: Boolean(config.spot_registration_enabled),
      fee: Number(config.spot_registration_fee || 0),
      feeUnit: 'per_team',
      currency: config.currency || 'INR',
      minTeamSize: config.min_team_size,
      maxTeamSize: config.max_team_size,
      paymentMode: config.spot_registration_payment_mode || 'both',
    },
  });
});

onboarderRouter.post('/captains', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || fullName.length < 2 || password.length < 8) {
    return c.json({ success: false, error: 'Provide the captain’s name, valid email, and a temporary password of at least 8 characters.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  if (!config.spot_registration_enabled) return c.json({ success: false, error: 'Spot registration is not enabled for this edition.' }, 403);
  try {
    const result = await db.signUpUser({
      email, password, fullName, role: 'captain', spotRegistrationAuthorized: true,
      phone: typeof body.phone === 'string' ? body.phone.trim() : undefined,
      organization: typeof body.organization === 'string' ? body.organization.trim() : undefined,
    });
    return c.json({ success: true, message: 'Captain account created. The captain must sign in and complete squad registration and authorization.', user: result.user }, 201);
  } catch (err: any) {
    const message = err.message || 'Unable to create captain account.';
    return c.json({ success: false, error: message }, message.includes('already') ? 409 : 400);
  }
});

onboarderRouter.post('/cash-payments/:orderId/confirm', async (c) => {
  const orderId = c.req.param('orderId');
  if (!/^cash_[A-Za-z0-9_-]+$/.test(orderId)) return c.json({ success: false, error: 'Invalid cash receipt reference.' }, 400);
  try {
    const result = await new DatabaseService(c.env).confirmCashPayment(orderId, c.get('user').id);
    return c.json({ message: result.duplicate ? 'Cash payment was already confirmed.' : 'Cash payment received and squad confirmed.', ...result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to confirm cash payment.' }, 400);
  }
});
