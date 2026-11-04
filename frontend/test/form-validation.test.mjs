import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldError } from '../src/utils/form-validation.ts';

test('required text rejects whitespace and enforces trimmed minimum lengths', () => {
  assert.ok(fieldError('   ', { required: true }));
  assert.ok(fieldError(' a ', { required: true, minLength: 2 }));
  assert.equal(fieldError(' Asha ', { required: true, minLength: 2 }), '');
});
test('blank optional values remain optional, including optional logos and contacts', () => {
  for (const type of ['text', 'url', 'email', 'tel', 'number']) assert.equal(fieldError('', { type, minLength: 3 }), '');
});
test('email and phone checks reject malformed input without truncating it', () => {
  assert.ok(fieldError('faculty@college', { type: 'email' }));
  assert.ok(fieldError('faculty @college.edu', { type: 'email' }));
  assert.equal(fieldError('faculty+spoc@college.edu', { type: 'email' }), '');
  assert.equal(fieldError('+91 98765 43210', { type: 'tel' }), '');
  assert.equal(fieldError('+1 (212) 555-1234', { type: 'tel' }), '');
  assert.ok(fieldError('98765abc43210', { type: 'tel' }));
  assert.ok(fieldError('123', { type: 'tel' }));
});
test('web URLs require HTTP(S), with length and numeric range validation', () => {
  for (const value of ['example.com', 'javascript:alert(1)', 'ftp://example.com']) assert.ok(fieldError(value, { type: 'url' }));
  assert.equal(fieldError('https://college.edu/logo.svg', { type: 'url' }), '');
  assert.ok(fieldError('abcd', { maxLength: 3 }));
  assert.ok(fieldError('NaN', { type: 'number' }));
  assert.ok(fieldError('-1', { type: 'number', min: '0' }));
  assert.ok(fieldError('101', { type: 'number', max: '100' }));
  assert.equal(fieldError('0', { type: 'number', min: '0' }), '');
});
test('password length checks preserve significant spaces', () => {
  assert.equal(fieldError(' pass123 ', { type: 'password', minLength: 9 }), '');
});
