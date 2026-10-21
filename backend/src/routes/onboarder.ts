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
    const body = await c.req.json().catch(() => ({}));
    const method = body.method === 'upi' ? 'upi' : 'cash';
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    if (method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI payment.' }, 400);
    const result = await new DatabaseService(c.env).confirmCashPayment(orderId, c.get('user').id, method, reference || undefined);
    return c.json({ message: result.duplicate ? 'Cash payment was already confirmed.' : 'Cash payment received and squad confirmed.', ...result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to confirm cash payment.' }, 400);
  }
});

onboarderRouter.get('/payments/:teamId', async (c) => {
  const team = await new DatabaseService(c.env).findPaymentCollection(c.req.param('teamId'));
  if (!team) return c.json({ success: false, error: 'No squad found for this team ID.' }, 404);
  return c.json({ success: true, team: { id: team.id, teamName: team.team_name, captainName: team.captain_name, captainPhone: team.captain_phone, status: team.status, payment: team.payments?.[0] || null } });
});

onboarderRouter.post('/visitors', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  if (!body || typeof body.fullName !== 'string' || body.fullName.trim().length < 2) return c.json({ success: false, error: 'Visitor name is required.' }, 400);
  const db = new DatabaseService(c.env); const editionSlug = c.env.EDITION_SLUG || '2026'; const config = await db.getEventConfig(editionSlug);
  const fee = config.visitor_payment_required ? Number(config.visitor_fee || 0) : 0;
  const method = body.paymentMethod === 'upi' ? 'upi' : body.paymentMethod === 'cash' ? 'cash' : undefined;
  const reference = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
  if (fee > 0 && !method) return c.json({ success: false, error: 'Select cash or UPI payment before recording this visitor.' }, 400);
  if (method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI visitor payment.' }, 400);
  const mode = config.visitor_payment_mode || 'both';
  if (method && mode !== 'both' && method !== mode) return c.json({ success: false, error: `Visitor payments are currently ${mode.toUpperCase()} only.` }, 403);
  const visitor = await db.recordVisitor({ editionSlug, fullName: body.fullName.trim(), phone: typeof body.phone === 'string' ? body.phone.trim() : undefined, email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined, organization: typeof body.organization === 'string' ? body.organization.trim() : undefined, purpose: typeof body.purpose === 'string' ? body.purpose.trim() : undefined, recordedBy: c.get('user').id, fee, paymentStatus: fee > 0 ? 'paid' : 'not_required', paymentMethod: method, paymentReference: reference || undefined });
  return c.json({ success: true, visitor }, 201);
});

onboarderRouter.get('/visitors', async (c) => {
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
