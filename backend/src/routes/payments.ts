import { PaymentCaptureRejected } from '../services/payment-capture.ts';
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
        plan: team.registration_plan || team.registration_plan_id || 'team_pass',
      }).catch(() => console.warn('[Payments] Confirmation email delivery failed'));
      await reminderService.dispatchAmbassadorMilestones(team.id);
    }
  } catch {
    console.warn('[Payments] Confirmation email dispatch failed');
  }
}

export async function confirmOnSitePaymentWithEmail(
  env: Record<string, string>,
  db: DatabaseService,
  orderId: string,
  actorId: string,
  method: 'cash' | 'upi',
  reference?: string,
) {
  const result = await db.confirmCashPayment(orderId, actorId, method, reference);
  if (!result.duplicate) {
    try {
      const payment = await db.getPayment(orderId);
      if (payment) await dispatchConfirmationEmailSafe(env, db, result.teamId, Number(payment.amount));
    } catch {
      console.warn('[Payments] On-site confirmation email dispatch failed');
    }
  }
  return result;
}

export const paymentsRouter = new Hono<{ Bindings: Record<string, string> }>();

function refundResponse(result: Awaited<ReturnType<DatabaseService['recordGatewayRefund']>>) {
  if (!result) return { success: true, processed: false, ignored: true };
  return {
    success: true,
    processed: true,
    duplicate: result.duplicate,
    attemptStatus: result.paymentStatus === 'refunded' ? 'refunded' : 'partial_refund',
    paymentStatus: result.paymentStatus,
    status: result.paymentStatus,
  };
}

export function validWebhookCapture(paymentId: unknown, amountSubunits: unknown, currency: unknown, allowOrderOnly = false): amountSubunits is number {
  return (allowOrderOnly && paymentId === undefined || typeof paymentId === 'string' && paymentId.trim().length > 0)
    && typeof amountSubunits === 'number' && Number.isSafeInteger(amountSubunits) && amountSubunits > 0
    && typeof currency === 'string' && /^[a-z]{3}$/i.test(currency);
}

function validRefundDetails(refundId: unknown, amountSubunits: number, currency: unknown) {
  return typeof refundId === 'string' && refundId.trim().length > 0 && refundId.length <= 128
    && Number.isSafeInteger(amountSubunits) && amountSubunits > 0
    && typeof currency === 'string' && /^[a-z]{3}$/i.test(currency);
}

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

  if (typeof orderId !== 'string' || !orderId.trim() || orderId.length > 64) {
    return c.json({ success: false, error: 'Invalid or missing orderId' }, 400);
  }

  if ((paymentId !== undefined && typeof paymentId !== 'string')
    || (signature !== undefined && typeof signature !== 'string')) {
    return c.json({ success: false, error: 'Invalid paymentId or signature' }, 400);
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
    console.warn('Rejected payment webhook', {
      provider: provider === 'cashfree' || provider === 'razorpay' ? provider : 'unknown',
    });
    return c.json({ success: false, error: 'Invalid or unverified webhook signature' }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ success: false, error: 'Malformed webhook payload' }, 400);
  }
  const eventType = provider === 'razorpay' ? payload?.event : payload?.type;
  if (typeof eventType !== 'string' || !eventType.trim()) {
    return c.json({ success: false, error: 'Missing webhook event type' }, 400);
  }

  try {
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

        if (!validWebhookCapture(paymentId, amountPaise, currency, event === 'order.paid' && !paymentEntity && orderEntity?.status === 'paid')) {
          return c.json({ success: false, error: 'Incomplete Razorpay capture details' }, 400);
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
        const refund = payload.payload?.refund?.entity;
        if (paymentEntity?.captured === false || (event === 'payment.refunded' && paymentEntity?.refund_status === 'partial')) {
          return c.json(refundResponse(null));
        }
        const orderId = paymentEntity?.order_id ?? payload.payload?.order?.entity?.id;
        if (typeof orderId !== 'string' || !orderId) {
          return c.json({ success: false, error: 'Missing order_id in Razorpay refund' }, 400);
        }
        if (event === 'refund.processed') {
          if (!validRefundDetails(refund?.id, refund?.amount, refund?.currency)
            || refund?.payment_id !== paymentEntity?.id) {
            return c.json({ success: false, error: 'Invalid Razorpay refund details' }, 400);
          }
          const result = await db.recordGatewayRefund({
            provider, orderId, refundId: refund.id, amountSubunits: refund.amount, currency: refund.currency,
          });
          return c.json(refundResponse(result));
        }
        return c.json(refundResponse(await db.recordGatewayRefund({ provider, orderId })));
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
        const currency = payload.data?.order?.order_currency;

        if (!orderId) {
          return c.json({ success: false, error: 'Missing order_id in Cashfree payload' }, 400);
        }

        // SECURITY FIX #8: Validate number and check for overflow
        const amountSubunits = orderAmount !== undefined ? (() => {
          const num = Number(orderAmount);
          if (!Number.isFinite(num)) {
            return null;
          }
          const subunits = Math.round(num * 100);
          if (!Number.isSafeInteger(subunits)) {
            return null;
          }
          return subunits;
        })() : undefined;
        if (!validWebhookCapture(paymentId, amountSubunits, currency)) {
          return c.json({ success: false, error: 'Incomplete Cashfree capture details' }, 400);
        }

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
      } else if (type === 'REFUND_STATUS_WEBHOOK' || type === 'REFUND_SUCCESS_WEBHOOK' || type === 'PAYMENT_REFUND_SUCCESS') {
        const refund = payload.data?.refund;
        const orderId = refund?.order_id ?? payload.data?.order?.order_id;
        if (refund?.refund_status !== undefined && refund.refund_status !== 'SUCCESS') {
          return c.json(refundResponse(null));
        }
        const amount = refund?.refund_amount;
        const amountSubunits = typeof amount === 'number' ? Math.round(amount * 100) : NaN;
        const refundId = refund?.refund_id;
        if (typeof orderId !== 'string' || !orderId
          || !validRefundDetails(refundId, amountSubunits, refund?.refund_currency)
          || (type === 'REFUND_STATUS_WEBHOOK' && refund?.refund_status !== 'SUCCESS')) {
          return c.json({ success: false, error: 'Invalid Cashfree refund details' }, 400);
        }
        const result = await db.recordGatewayRefund({
          provider, orderId, refundId, amountSubunits, currency: refund.refund_currency,
        });
        return c.json(refundResponse(result));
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
  } catch (error) {
    if (error instanceof PaymentCaptureRejected) {
      return c.json({ success: false, error: error.message }, 400);
    }
    const reference = crypto.randomUUID();
    console.error('Payment webhook processing failed', { provider, reference });
    return c.json({ success: false, error: 'Payment processing temporarily unavailable', reference }, 503);
  }
});
