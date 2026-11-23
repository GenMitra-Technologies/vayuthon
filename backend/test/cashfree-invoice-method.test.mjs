import assert from 'node:assert/strict';
import test from 'node:test';
import { CashfreeProvider } from '../src/services/providers/cashfree.ts';

test('Cashfree payment details use the successful transaction and ignore failed attempts', async (t) => {
  const gateway = new CashfreeProvider({ ENVIRONMENT: 'staging', CASHFREE_APP_ID: 'test', CASHFREE_SECRET_KEY: 'test' });
  const order = { orderId: 'CF_draft_1234', paymentId: 'verified_CF_draft_1234', amountSubunits: 49900, currency: 'INR' };
  const paid = { cf_payment_id: '456', order_id: order.orderId, payment_status: 'SUCCESS', is_captured: true, payment_amount: 499, payment_currency: 'INR', payment_group: 'upi' };
  let payments = [{ ...paid, cf_payment_id: '123', payment_status: 'FAILED', payment_group: 'debit_card' }, paid];
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://sandbox.cashfree.com/pg/orders/CF_draft_1234/payments');
    return Response.json(payments);
  });

  assert.equal(await gateway.getCapturedPaymentMethod(order), 'UPI');
  assert.equal(await gateway.getCapturedPaymentMethod({ ...order, paymentId: '123' }), undefined);
  payments = [paid, { ...paid, cf_payment_id: '789', payment_group: 'debit_card' }];
  assert.equal(await gateway.getCapturedPaymentMethod(order), undefined);
  assert.equal(await gateway.getCapturedPaymentMethod({ ...order, paymentId: '789' }), 'Debit card');
});
