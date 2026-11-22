import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { PaymentService } from '../services/payment-service.ts';
import { ReminderService } from '../services/reminder-service.ts';
import type { PaymentProviderName } from '../types/index.ts';

export async function dispatchConfirmationEmailSafe(env: any, db: DatabaseService, teamId?: string, fee: number = 0) {
  if (!teamId) return;
  try {
    const team = await db.getTeamById(teamId);
    if (team) {
      const reminderService = new ReminderService(env);
      await reminderService.sendPaymentConfirmationEmail({
        teamId: team.id,
        teamName: team.team_name,
        captainEmail: team.captain_email,
        captainName: team.captain_name,
        referralCode: team.referral_code,
        fee,
        plan: team.registration_plan || 'team_pass',
      }).catch((err) => console.warn('[Payments] Confirmation email failed non-critically:', err));
      await reminderService.dispatchAmbassadorMilestones(team.id);
    }
  } catch (err) {
    console.warn('[Payments] Confirmation email dispatch failed non-critically:', err);
  }
}

export const paymentsRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * Client Checkout Verification
 * Verifies gateway payments server-side without trusting client claims.
 * For Razorpay: validates HMAC signature.
 * For Cashfree: queries provider order status or verifies recorded state.
 */
paymentsRouter.post('/verify', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }
  const { provider, orderId, paymentId, signature } = (body || {}) as {
    provider: PaymentProviderName;
    orderId: string;
    paymentId?: string;
    signature?: string;
  };

  if (!orderId) {
    return c.json({ success: false, error: 'Missing orderId' }, 400);
  }

  if (provider === 'razorpay' && (!paymentId || !signature)) {
    return c.json({ success: false, error: 'Missing paymentId or signature for Razorpay verification' }, 400);
  }

  const paymentService = new PaymentService(c.env);
  const db = new DatabaseService(c.env);

  const payment = await db.getPayment(orderId);
  if (!payment) {
    return c.json({ success: false, error: 'Payment order not found' }, 404);
  }

  if (payment.provider !== provider) {
    return c.json({ success: false, error: 'Payment provider does not match the stored order' }, 400);
  }

  if (payment.status === 'success') {
    return c.json({
      success: true,
      message: 'Payment already verified and squad previously confirmed.',
      orderId,
      status: 'confirmed',
      duplicate: true,
    });
  }

  const verification = await paymentService.verifyCheckout(provider, {
    orderId,
    paymentId,
    signature,
    expectedAmountSubunits: payment.amount_subunits,
    expectedCurrency: payment.currency,
  });

  if (!verification.valid) {
    return c.json({ success: false, error: verification.error || 'Payment verification failed or payment not yet completed' }, 400);
  }

  try {
    const result = await db.markPaymentSuccess({
      orderId,
      paymentId: paymentId || `verified_${orderId}`,
      signature: signature || undefined,
      capturedAmountSubunits: verification.amountSubunits,
      capturedCurrency: verification.currency,
    });

    if (!result.duplicate) {
      await dispatchConfirmationEmailSafe(c.env, db, result.teamId, Number(payment.amount) || 0);
    }

    return c.json({
      success: true,
      message: result.duplicate
        ? 'Payment already verified and squad previously confirmed.'
        : 'Payment verified successfully. Squad registration confirmed!',
      orderId,
      status: 'confirmed',
      duplicate: result.duplicate,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 409);
  }
});

/**
 * Payment Status Query Endpoint
 * Reads current order and registration state directly from database
 */
paymentsRouter.get('/status/:orderId', async (c) => {
  const orderId = c.req.param('orderId');
  if (!orderId || !/^[a-zA-Z0-9_-]{8,64}$/.test(orderId)) {
    return c.json({ success: false, error: 'Invalid or missing orderId format' }, 400);
  }

  const db = new DatabaseService(c.env);
  const payment = await db.getPayment(orderId);
  if (!payment) {
    return c.json({ success: false, error: 'Order not found' }, 404);
  }

  // Return only payment metadata required by the status page.
  // Never returns team_id, participant names, emails, phone numbers, or internal database keys.
  // This endpoint is read-only and cannot authorize or confirm registrations independently.
  return c.json({
    success: true,
    orderId: payment.order_id,
    status: payment.status,
    provider: payment.provider,
    verified: payment.status === 'success',
  });
});

/**
 * Webhook Endpoint (Idempotent Event Processing for Razorpay & Cashfree)
 * Enforces cryptographic signature verification across ALL environments.
 */
paymentsRouter.post('/webhook/:provider', async (c) => {
  const provider = c.req.param('provider') as PaymentProviderName;
  const rawBody = await c.req.text();
  const headers = c.req.header();

  const paymentService = new PaymentService(c.env);
  const db = new DatabaseService(c.env);

  // Enforce webhook signature validation in EVERY environment (fails closed if secret missing or signature invalid)
  const isValid = await paymentService.verifyWebhook(provider, headers, rawBody);
  if (!isValid) {
    // Keep failed gateway tests observable without logging a signature, payment
    // details, or the webhook body. This distinguishes an unreachable endpoint
    // from an unsigned request, a missing binding, or a clock/signature mismatch.
    let eventType: string | undefined;
    try {
      const payload = JSON.parse(rawBody) as { type?: unknown; event?: unknown };
      const candidate = provider === 'cashfree' ? payload.type : payload.event;
      eventType = typeof candidate === 'string' ? candidate : undefined;
    } catch {
      // An invalid body remains a rejected webhook; there is nothing else to log.
    }

    const header = (name: string): string | undefined => {
      const expected = name.toLowerCase();
      return Object.entries(headers).find(([key]) => key.toLowerCase() === expected)?.[1];
    };
    console.warn('Rejected payment webhook', {
      provider,
      eventType: eventType || 'unknown',
      bodyBytes: rawBody.length,
      hasSignature: Boolean(header(provider === 'cashfree' ? 'x-webhook-signature' : 'x-razorpay-signature')),
      hasTimestamp: provider === 'cashfree' ? Boolean(header('x-webhook-timestamp')) : undefined,
    });
    return c.json({ success: false, error: 'Invalid or unverified webhook signature' }, 401);
  }

  try {
    const payload = JSON.parse(rawBody);

    if (provider === 'razorpay') {
      const event = payload.event;
      if (event === 'payment.captured' || event === 'order.paid') {
        const paymentEntity = payload.payload?.payment?.entity;
        const orderEntity = payload.payload?.order?.entity;
        const orderId = paymentEntity?.order_id || orderEntity?.id;
        const paymentId = paymentEntity?.id;
        const amountPaise = paymentEntity?.amount ?? orderEntity?.amount;
        const currency = paymentEntity?.currency || orderEntity?.currency;

        if (!orderId) {
          return c.json({ success: false, error: 'Missing order_id in webhook entity' }, 400);
        }

        const res = await db.markPaymentSuccess({
          orderId,
          paymentId,
          capturedAmountSubunits: amountPaise,
          capturedCurrency: currency,
        });

        if (!res.duplicate) {
          await dispatchConfirmationEmailSafe(c.env, db, res.teamId, amountPaise ? Math.round(amountPaise / 100) : 0);
        }

        return c.json({
          success: true,
          processed: true,
          duplicate: res.duplicate,
          attemptStatus: 'captured',
          paymentStatus: 'success',
          status: 'success',
        }, 200);
      } else if (event === 'payment.refunded' || event === 'refund.processed') {
        const paymentEntity = payload.payload?.payment?.entity;
        const orderEntity = payload.payload?.order?.entity;
        const orderId = paymentEntity?.order_id || orderEntity?.id;
        if (orderId) {
          await db.markPaymentRefunded(orderId);
        }
        return c.json({
          success: true,
          processed: true,
          attemptStatus: 'refunded',
          paymentStatus: 'refunded',
          status: 'refunded',
        }, 200);
      } else if (event === 'payment.failed') {
        const paymentEntity = payload.payload?.payment?.entity;
        const orderEntity = payload.payload?.order?.entity;
        const orderId = paymentEntity?.order_id || orderEntity?.id;
        if (!orderId) {
          return c.json({ success: false, error: 'Missing order_id in webhook entity' }, 400);
        }

        const res = await db.markPaymentFailed(orderId);
        return c.json({
          success: true,
          processed: res.processed,
          ignored: res.ignored,
          attemptStatus: res.attemptStatus,
          paymentStatus: res.paymentStatus,
          status: res.paymentStatus,
          ...(res.reason ? { reason: res.reason } : {}),
        }, 200);
      }
    } else if (provider === 'cashfree') {
      const type = payload.type;
      if (type === 'PAYMENT_SUCCESS_WEBHOOK') {
        const orderId = payload.data?.order?.order_id;
        const paymentId = payload.data?.payment?.cf_payment_id?.toString();
        const orderAmount = payload.data?.order?.order_amount;
        const currency = payload.data?.order?.order_currency || 'INR';

        if (!orderId) {
          return c.json({ success: false, error: 'Missing order_id in Cashfree payload' }, 400);
        }

        // SECURITY FIX #8: Validate number and check for overflow
        const amountSubunits = orderAmount !== undefined ? (() => {
          const num = Number(orderAmount);
          if (!Number.isFinite(num)) {
            throw new Error('Invalid order amount');
          }
          const subunits = Math.round(num * 100);
          if (!Number.isSafeInteger(subunits)) {
            throw new Error('Amount too large for safe integer conversion');
          }
          return subunits;
        })() : undefined;

        const res = await db.markPaymentSuccess({
          orderId,
          paymentId,
          capturedAmountSubunits: amountSubunits,
          capturedCurrency: currency,
        });

        if (!res.duplicate) {
          await dispatchConfirmationEmailSafe(c.env, db, res.teamId, orderAmount ? Number(orderAmount) : 0);
        }

        return c.json({
          success: true,
          processed: true,
          duplicate: res.duplicate,
          attemptStatus: 'captured',
          paymentStatus: 'success',
          status: 'success',
        }, 200);
      } else if (type === 'REFUND_SUCCESS_WEBHOOK' || type === 'PAYMENT_REFUND_SUCCESS') {
        const orderId = payload.data?.order?.order_id;
        if (orderId) {
          await db.markPaymentRefunded(orderId);
        }
        return c.json({
          success: true,
          processed: true,
          attemptStatus: 'refunded',
          paymentStatus: 'refunded',
          status: 'refunded',
        }, 200);
      } else if (type === 'PAYMENT_FAILED_WEBHOOK') {
        const orderId = payload.data?.order?.order_id;
        if (!orderId) {
          return c.json({ success: false, error: 'Missing order_id in Cashfree payload' }, 400);
        }

        const res = await db.markPaymentFailed(orderId);
        return c.json({
          success: true,
          processed: res.processed,
          ignored: res.ignored,
          attemptStatus: res.attemptStatus,
          paymentStatus: res.paymentStatus,
          status: res.paymentStatus,
          ...(res.reason ? { reason: res.reason } : {}),
        }, 200);
      }
    }

    // Return 200 acknowledging unhandled/informational event types
    return c.json({ success: true, processed: false, ignored: true }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Malformed webhook payload' }, 400);
  }
});
