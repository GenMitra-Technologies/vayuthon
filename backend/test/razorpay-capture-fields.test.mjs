import test from 'node:test';
import assert from 'node:assert/strict';
import { PaymentService } from '../src/services/payment-service.ts';
import { generateHmacSha256Hex } from '../src/utils/crypto.ts';

test('Real Razorpay checkout requires complete matching capture details', async () => {
  const secret = 'regression-test-secret';
  const service = new PaymentService({ ENVIRONMENT: 'production', RAZORPAY_KEY_ID: 'rzp_live_fixture', RAZORPAY_KEY_SECRET: secret });
  const orderId = 'order_fixture';
  const paymentId = 'pay_fixture';
  const signature = await generateHmacSha256Hex(secret, orderId + '|' + paymentId);
  const params = { orderId, paymentId, signature, expectedAmountSubunits: 49900, expectedCurrency: 'INR' };
  const valid = { status: 'captured', order_id: orderId, amount: 49900, currency: 'INR' };
  const original = globalThis.fetch;
  try {
    for (const details of [
      { ...valid, order_id: undefined },
      { ...valid, amount: undefined },
      { ...valid, amount: 0 },
      { ...valid, currency: undefined },
      { ...valid, amount: 1 },
      { ...valid, order_id: 'order_other' },
      { ...valid, currency: 'USD' },
    ]) {
      globalThis.fetch = async () => Response.json(details);
      assert.equal((await service.verifyCheckout('razorpay', params)).valid, false);
    }
    globalThis.fetch = async () => Response.json(valid);
    assert.deepEqual(await service.verifyCheckout('razorpay', params), { valid: true, amountSubunits: 49900, currency: 'INR' });
  } finally {
    globalThis.fetch = original;
  }
});

test('Offline Razorpay checkout retains simulated capture compatibility', async () => {
  const service = new PaymentService({ ENVIRONMENT: 'test' });
  const result = await service.verifyCheckout('razorpay', { orderId: 'order_sim_fixture', paymentId: 'pay_fixture', signature: 'fixture', expectedAmountSubunits: 49900, expectedCurrency: 'INR' });
  assert.deepEqual(result, { valid: true, amountSubunits: 49900, currency: 'INR' });
});
