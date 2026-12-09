import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCrmOutreachDraft, latestCompletedCrmContact, outreachEmailHref, outreachWhatsAppHref } from '../../shared/crm-outreach.ts';

test('CRM drafts distinguish each registration stage and never request duplicate payment', () => {
  assert.match(buildCrmOutreachDraft('squad_pending', 'whatsapp').body, /create or join a squad/);
  assert.match(buildCrmOutreachDraft('squad_created', 'email').body, /squad is saved/);
  assert.match(buildCrmOutreachDraft('payment_pending', 'whatsapp').body, /please don’t pay again/);
  assert.match(buildCrmOutreachDraft('payment_pending', 'call').body, /verify it before suggesting another payment/);
  assert.match(buildCrmOutreachDraft('squad_incomplete', 'email').body, /finishing your squad details/);
  assert.match(buildCrmOutreachDraft('waitlisted', 'email').body, /No payment is needed/);
  assert.match(buildCrmOutreachDraft('squad_pending', 'whatsapp').body, /https:\/\/vayuthon\.genmitra\.com\/dashboard\/#squad/);
});

test('CRM draft links encode edits and allow only one valid recipient', () => {
  assert.equal(outreachEmailHref('test+crm@example.test', 'Hi\r\nOther', 'Check & reply'),
    'mailto:test%2Bcrm@example.test?subject=Hi%20%20Other&body=Check%20%26%20reply');
  assert.equal(outreachEmailHref('target@example.test,bcc@example.test', 'Hi', 'Text'), null);
  assert.equal(outreachEmailHref('target@example.test?bcc=other@example.test', 'Hi', 'Text'), null);
  assert.equal(outreachWhatsAppHref('98765 43210', 'Review & reply'), 'https://wa.me/919876543210?text=Review%20%26%20reply');
  assert.equal(outreachWhatsAppHref('+1 (415) 555-0123', 'Hi'), 'https://wa.me/14155550123?text=Hi');
  assert.equal(outreachWhatsAppHref('https://example.test/919876543210', 'Hi'), null);
});

test('last logged contact excludes notes, drafts, and invalid contact entries', () => {
  const notes = [
    { kind: 'contact', channel: 'call', created_at: '2026-12-09T08:00:00Z', author_id: 'first' },
    { kind: 'contact', channel: 'whatsapp', created_at: '2026-12-09T10:00:00Z', author_id: 'second' },
    { kind: 'draft', channel: 'email', created_at: '2026-12-10T12:30:00Z' },
    { kind: 'contact', channel: 'email', created_at: 'not a date' },
    { kind: 'contact', channel: 'constructor', created_at: '2026-12-12T12:30:00Z' },
    { note: 'An internal note', created_at: '2026-12-11T12:30:00Z' },
  ];
  assert.deepEqual(latestCompletedCrmContact(notes), { channel: 'whatsapp', created_at: '2026-12-09T10:00:00Z', author_id: 'second' });
  assert.equal(latestCompletedCrmContact(notes.slice(2)), null);
});
