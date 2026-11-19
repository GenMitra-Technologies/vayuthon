/**
 * Safe Number Utility Tests
 * Tests for Issue #1 - Critical Number Validation Fix
 *
 * Run with: node --test test/safe-number.test.mjs
 */

import { test } from 'node:test';
import assert from 'node:assert';
import {
  safeNumber,
  safeAmountToSubunits,
  safeSubunitsToAmount,
  safeNumberInRange,
  safeParseInt,
  isSafeNumber,
} from '../src/utils/safe-number.ts';

test('safeNumber: handles valid numbers', () => {
  assert.strictEqual(safeNumber(42), 42);
  assert.strictEqual(safeNumber(3.14), 3.14);
  assert.strictEqual(safeNumber(0), 0);
  assert.strictEqual(safeNumber(-10), -10);
  assert.strictEqual(safeNumber('123'), 123);
  assert.strictEqual(safeNumber('45.67'), 45.67);
});

test('safeNumber: returns default for invalid inputs', () => {
  assert.strictEqual(safeNumber(NaN), 0);
  assert.strictEqual(safeNumber(NaN, 99), 99);
  assert.strictEqual(safeNumber(Infinity), 0);
  assert.strictEqual(safeNumber(-Infinity), 0);
  assert.strictEqual(safeNumber(null), 0);
  assert.strictEqual(safeNumber(undefined), 0);
  assert.strictEqual(safeNumber(''), 0);
  assert.strictEqual(safeNumber('abc'), 0);
  assert.strictEqual(safeNumber('null'), 0);
  assert.strictEqual(safeNumber('undefined'), 0);
  assert.strictEqual(safeNumber({}, 100), 100);
  assert.strictEqual(safeNumber([], 50), 0); // Array Number([]) is 0, so safeNumber returns 0 unless default matches 0
});

test('safeAmountToSubunits: converts valid amounts', () => {
  assert.strictEqual(safeAmountToSubunits(100, 'INR'), 10000);
  assert.strictEqual(safeAmountToSubunits(99.99, 'INR'), 9999);
  assert.strictEqual(safeAmountToSubunits(0.01, 'INR'), 1);
  assert.strictEqual(safeAmountToSubunits(1500, 'INR'), 150000);
});

test('safeAmountToSubunits: throws for amounts exceeding limits', () => {
  assert.throws(() => {
    safeAmountToSubunits(20_000_000, 'INR'); // Exceeds 10 crore
  }, /exceeds maximum/);

  assert.throws(() => {
    safeAmountToSubunits(200_000, 'USD'); // Exceeds $150k
  }, /exceeds maximum/);
});

test('safeAmountToSubunits: throws for amounts below minimum', () => {
  assert.throws(() => {
    safeAmountToSubunits(0.001, 'INR'); // Below 1 paisa
  }, /below minimum/);
});

test('safeAmountToSubunits: throws for unsafe integers', () => {
  assert.throws(() => {
    safeAmountToSubunits(Number.MAX_SAFE_INTEGER, 'INR');
  }, /exceeds maximum|unsafe integer/);
});

test('safeAmountToSubunits: handles invalid inputs with default', () => {
  assert.strictEqual(safeAmountToSubunits(NaN, 'INR', 0), 0);
  assert.strictEqual(safeAmountToSubunits(null, 'INR', 0), 0);
  assert.strictEqual(safeAmountToSubunits('invalid', 'INR', 0), 0);
});

test('safeSubunitsToAmount: converts subunits to amount', () => {
  assert.strictEqual(safeSubunitsToAmount(10000), 100);
  assert.strictEqual(safeSubunitsToAmount(9999), 99.99);
  assert.strictEqual(safeSubunitsToAmount(1), 0.01);
  assert.strictEqual(safeSubunitsToAmount(0), 0);
});

test('safeNumberInRange: clamps values to range', () => {
  assert.strictEqual(safeNumberInRange(50, 0, 100), 50);
  assert.strictEqual(safeNumberInRange(-10, 0, 100), 0);
  assert.strictEqual(safeNumberInRange(150, 0, 100), 100);
  assert.strictEqual(safeNumberInRange('75', 0, 100), 75);
  assert.strictEqual(safeNumberInRange(NaN, 0, 100), 0);
  assert.strictEqual(safeNumberInRange(NaN, 0, 100, 50), 50);
});

test('safeParseInt: parses valid integers', () => {
  assert.strictEqual(safeParseInt('42'), 42);
  assert.strictEqual(safeParseInt('100', 0, 10), 100);
  assert.strictEqual(safeParseInt('FF', 0, 16), 255);
  assert.strictEqual(safeParseInt('1010', 0, 2), 10);
  assert.strictEqual(safeParseInt(42.7), 42);
});

test('safeParseInt: returns default for invalid inputs', () => {
  assert.strictEqual(safeParseInt('abc'), 0);
  assert.strictEqual(safeParseInt('abc', 99), 99);
  assert.strictEqual(safeParseInt(''), 0);
  assert.strictEqual(safeParseInt(null), 0);
  assert.strictEqual(safeParseInt(undefined), 0);
  assert.strictEqual(safeParseInt(NaN), 0);
});

test('isSafeNumber: validates safe numbers', () => {
  assert.strictEqual(isSafeNumber(42), true);
  assert.strictEqual(isSafeNumber(0), true);
  assert.strictEqual(isSafeNumber(-10), true);
  assert.strictEqual(isSafeNumber(3.14), true);
  assert.strictEqual(isSafeNumber(NaN), false);
  assert.strictEqual(isSafeNumber(Infinity), false);
  assert.strictEqual(isSafeNumber(-Infinity), false);
  assert.strictEqual(isSafeNumber('42'), false);
  assert.strictEqual(isSafeNumber(null), false);
  assert.strictEqual(isSafeNumber(undefined), false);
});

test('Real-world scenario: payment calculation', () => {
  // Simulating coupon discount calculation
  const originalFee = 1500;
  const discountPercent = 10;

  const discountAmount = safeNumber((originalFee * discountPercent) / 100);
  assert.strictEqual(discountAmount, 150);

  const finalAmount = safeNumber(originalFee - discountAmount);
  assert.strictEqual(finalAmount, 1350);

  const finalSubunits = safeAmountToSubunits(finalAmount, 'INR');
  assert.strictEqual(finalSubunits, 135000);
});

test('Real-world scenario: corrupted API response', () => {
  // Simulating API returning invalid data
  const corruptedResponses = [
    { finalAmount: 'NaN' },
    { finalAmount: null },
    { finalAmount: undefined },
    { finalAmount: Infinity },
    { finalAmount: 'invalid' },
  ];

  corruptedResponses.forEach(response => {
    const amount = safeNumber(response.finalAmount, 0);
    assert.strictEqual(amount, 0, `Failed for: ${JSON.stringify(response)}`);
  });
});
