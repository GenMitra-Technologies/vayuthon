import test from 'node:test';
import assert from 'node:assert/strict';
import { PaymentService } from '../src/services/payment-service.ts';

test('Cashfree checkout rejects mismatched order identity and unsafe amounts', async (t) => {
  const service = new PaymentService({ ENVIRONMENT: 'production', CASHFREE_APP_ID: 'fixture', CASHFREE_SECRET_KEY: 'fixture' });
  const params = { orderId: 'CF_fixture', expectedAmountSubunits: 49900, expectedCurrency: 'INR' };
  const valid = { order_id: params.orderId, order_status: 'PAID', order_amount: 499, order_currency: 'INR' };
  let response = valid;
  t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  for (const details of [
    { ...valid, order_id: 'CF_other' },
    { ...valid, order_id: undefined },
    { ...valid, order_amount: Number.MAX_SAFE_INTEGER },
    { ...valid, order_amount: 0 },
  ]) {
    response = details;
    assert.equal((await service.verifyCheckout('cashfree', params)).valid, false);
  }
  response = { ...valid, order_amount: Number.MAX_SAFE_INTEGER };
  assert.equal((await service.verifyCheckout('cashfree', { orderId: params.orderId })).valid, false);
  response = valid;
  assert.deepEqual(await service.verifyCheckout('cashfree', params), { valid: true, amountSubunits: 49900, currency: 'INR' });
});
