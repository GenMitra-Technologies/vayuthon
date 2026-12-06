import test from 'node:test';
import assert from 'node:assert/strict';
import { validWebhookCapture } from '../src/routes/payments.ts';

test('Webhook capture evidence requires payment ID, positive integer amount and currency', () => {
  assert.equal(validWebhookCapture('pay_fixture', 49900, 'INR'), true);
  for (const args of [
    [undefined, 49900, 'INR'], ['', 49900, 'INR'],
    ['pay_fixture', undefined, 'INR'], ['pay_fixture', null, 'INR'],
    ['pay_fixture', 0, 'INR'], ['pay_fixture', -1, 'INR'],
    ['pay_fixture', 1.5, 'INR'], ['pay_fixture', '49900', 'INR'],
    ['pay_fixture', 49900, undefined], ['pay_fixture', 49900, ''],
    ['pay_fixture', 49900, ['INR']],
  ]) assert.equal(validWebhookCapture(...args), false);
});
