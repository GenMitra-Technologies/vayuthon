import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';

export const onboarderRouter = new Hono<{ Bindings: Record<string, string> }>();

// Onboarders provision captain access and confirm cash they physically receive.
// Coordinators and administrators can oversee and support desk operations.
onboarderRouter.use('*', requireAuth(['onboarder', 'coordinator', 'admin', 'super_admin']));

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

onboarderRouter.get('/overview', async (c) => {
  try {
    const overview = await new DatabaseService(c.env).getOnboarderOverview(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, overview });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load the onboarder overview.' }, 500);
  }
});

onboarderRouter.post('/captains', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!/^[A-Za-z][A-Za-z .'-]{1,69}$/.test(fullName) || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8 || (phone && !/^[6-9]\d{9}$/.test(phone))) {
    return c.json({ success: false, error: 'Provide the captain’s name, valid email, and a temporary password of at least 8 characters.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  if (!config.spot_registration_enabled) return c.json({ success: false, error: 'Spot registration is not enabled for this edition.' }, 403);
  try {
    const result = await db.signUpUser({
      email, password, fullName, role: 'captain', spotRegistrationAuthorized: true,
      phone: phone || undefined,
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
  if (!/^(cash|cash_upgrade)_[A-Za-z0-9_-]+$/.test(orderId)) return c.json({ success: false, error: 'Invalid cash receipt reference.' }, 400);
  try {
    const body = await c.req.json().catch(() => ({}));
    const method = body.method === 'upi' ? 'upi' : 'cash';
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    if (orderId.startsWith('cash_upgrade_') && method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI payment.' }, 400);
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
  return c.json({ success: true, team: { id: team.id, publicId: team.public_id, teamName: team.team_name, captainName: team.captain_name, captainPhone: team.captain_phone, status: team.status, registrationPlan: team.registration_plan, originalPrice: team.original_price, amountPaid: team.amount_paid, payment: team.payments?.[0] || null } });
});

onboarderRouter.post('/visitors', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const organization = typeof body?.organization === 'string' ? body.organization.trim() : '';
  const purpose = typeof body?.purpose === 'string' ? body.purpose.trim() : '';
  if (!body || !/^[A-Za-z][A-Za-z .'-]{1,69}$/.test(fullName)) return c.json({ success: false, error: 'Enter a visitor name between 2 and 70 letters.' }, 400);
  if (phone && !/^[6-9]\d{9}$/.test(phone)) return c.json({ success: false, error: 'Enter a valid 10-digit Indian phone number.' }, 400);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return c.json({ success: false, error: 'Enter a valid email address.' }, 400);
  if (organization.length > 120 || purpose.length > 240) return c.json({ success: false, error: 'Organisation or visit purpose is too long.' }, 400);
  const db = new DatabaseService(c.env); const editionSlug = c.env.EDITION_SLUG || '2026'; const config = await db.getEventConfig(editionSlug);
  if (config.visitor_registration_enabled === false) return c.json({ success: false, error: 'Visitor registration is currently closed.' }, 403);
  const fee = config.visitor_payment_required ? Number(config.visitor_fee || 0) : 0;
  const method = body.paymentMethod === 'upi' ? 'upi' : body.paymentMethod === 'cash' ? 'cash' : undefined;
  const reference = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
  if (fee > 0 && !method) return c.json({ success: false, error: 'Select cash or UPI payment before recording this visitor.' }, 400);
  if (method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI visitor payment.' }, 400);
  const mode = config.visitor_payment_mode || 'both';
  if (method && mode !== 'both' && method !== mode) return c.json({ success: false, error: `Visitor payments are currently ${mode.toUpperCase()} only.` }, 403);
  const visitor = await db.recordVisitor({ editionSlug, fullName, phone: phone || undefined, email: email || undefined, organization: organization || undefined, purpose: purpose || undefined, recordedBy: c.get('user').id, fee, paymentStatus: fee > 0 ? 'paid' : 'not_required', paymentMethod: method, paymentReference: reference || undefined });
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
