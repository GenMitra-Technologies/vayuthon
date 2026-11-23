import assert from 'node:assert/strict';
import test from 'node:test';
import { RazorpayProvider } from '../src/services/providers/razorpay.ts';

test('invoice looks up the captured Razorpay method and verifies the transaction', async (t) => {
  const gateway = new RazorpayProvider({ ENVIRONMENT: 'staging', RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'test' });
  const order = { orderId: 'order_123', paymentId: 'pay_456', amountSubunits: 49900, currency: 'INR' };
  const payment = { id: 'pay_456', order_id: 'order_123', status: 'captured', amount: 49900, currency: 'INR' };
  let details = { ...payment, method: 'card', card: { type: 'debit' } };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/orders/order_123/payments')) {
      return Response.json({ items: [{ ...payment, status: 'failed', method: 'card' }, { ...payment, method: 'upi' }] });
    }
    assert.equal(url, 'https://api.razorpay.com/v1/payments/pay_456?expand%5B%5D=card');
    return Response.json(details);
  });

  assert.equal(await gateway.getCapturedPaymentMethod(order), 'Debit card');
  details = { ...payment, method: 'card', card: { type: 'credit' } };
  assert.equal(await gateway.getCapturedPaymentMethod(order), 'Credit card');
  details = { ...payment, method: 'wallet', amount: 119900 };
  assert.equal(await gateway.getCapturedPaymentMethod(order), undefined);
  assert.equal(await gateway.getCapturedPaymentMethod({ ...order, paymentId: null }), 'UPI');
  assert.equal(fetchMock.mock.callCount(), 4);
});
