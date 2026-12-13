import test from 'node:test';
import assert from 'node:assert/strict';
import { RegistrationRemindersService } from '../src/services/database/registration-reminders.ts';
import { mockStorage } from '../src/services/database/mock-storage.ts';
import { buildWaitlistQueue, ownWaitlistStatus } from '../src/services/admin-waitlist-queue.ts';

const row = (id, email, status, day, extras = {}) => ({
  id, email, status, name: id, created_at: `2026-12-${day}T00:00:00Z`, ...extras,
});

test('normalizes email and preserves place, current status and actual grant across duplicates', () => {
  const rows = [
    row('duplicate', 'Team@example.test', 'notified', 14, { notified_at: '2026-12-14T05:00:00Z' }),
    row('granted', 'two@example.test', 'notified', 14),
    row('original', ' team@example.test ', 'waiting', 12),
    row('other', 'two@example.test', 'waiting', 13),
    row('third', 'another@example.test', 'waiting', 15, { name: 'original' }),
  ];
  const actual = buildWaitlistQueue(rows, new Set(), [{ waitlist_id: 'granted', consumed_team_id: null }]);
  assert.deepEqual(actual.map(({ id, queue, status, createdAt }) => [id, queue, status, createdAt.slice(8, 10)]), [
    ['original', 'active', 'notified', '12'],
    ['granted', 'granted', 'notified', '13'],
    ['third', 'active', 'waiting', '15'],
  ]);
  assert.equal(actual[0].notifiedAt, '2026-12-14T05:00:00Z');
  assert.equal(actual[1].registrationGrant, 'granted');
});

test('current squad membership and consumed grants stay in history without hiding fresh unrelated requests', () => {
  const rows = [
    row('captain', ' CAPTAIN@example.test ', 'notified', 12),
    row('member', 'member@example.test', 'waiting', 13),
    row('used', 'used@example.test', 'notified', 14),
    row('used-copy', 'used@example.test', 'waiting', 15),
    row('cancelled', 'cancelled@example.test', 'cancelled', 13),
    row('new', 'login-only@example.test', 'waiting', 16),
  ];
  const actual = buildWaitlistQueue(rows, new Set(['captain@example.test', 'member@example.test']), [
    { waitlist_id: 'used', consumed_team_id: 'team-1' },
  ]);
  assert.deepEqual(actual.filter(entry => entry.queue === 'active').map(entry => entry.id), ['new']);
  assert.deepEqual(actual.filter(entry => entry.status === 'registered').map(entry => entry.id), ['captain', 'member']);
  assert.equal(actual.find(entry => entry.id === 'used').registrationGrant, 'used');
});

test('registration snapshot matches captain and roster email without treating cancelled squads or profiles as registrations', async () => {
  const edition = 'queue-fixture';
  const stamp = '2026-12-12T00:00:00Z';
  const teams = [
    { id: 'paid', edition_slug: edition, status: 'confirmed', captain_email: 'Captain@example.test' },
    { id: 'unpaid', edition_slug: edition, status: 'pending_payment', captain_email: 'Unpaid@example.test' },
    { id: 'cancelled-team', edition_slug: edition, status: 'cancelled', captain_email: 'Cancelled@example.test' },
    { id: 'waitlisted-team', edition_slug: edition, status: 'waitlisted', captain_email: 'Waitlisted@example.test' },
    { id: 'elsewhere', edition_slug: 'different-edition', status: 'confirmed', captain_email: 'Other@example.test' },
  ];
  const member = { id: 'member', team_id: 'paid', edition_slug: edition, email: ' Member@example.test ' };
  const account = { id: 'login-only', role: 'captain', email: 'Account@example.test', created_at: stamp };
  mockStorage.teams.push(...teams);
  mockStorage.participants.push(member);
  mockStorage.profiles.push(account);
  try {
    const service = new RegistrationRemindersService({ assertCanExecute() {}, isLive: false, client: null }, {
      async getEventConfig() { return { registration_open_at: stamp }; },
    });
    const result = await service.getRegistrationFollowUpAccounts(edition);
    assert.deepEqual([...result.registeredEmails].sort(), ['captain@example.test', 'member@example.test', 'unpaid@example.test']);
    assert.ok(result.pendingSquadAccounts.some(profile => profile.id === 'login-only'));
  } finally {
    mockStorage.teams.splice(-teams.length);
    mockStorage.participants.pop();
    mockStorage.profiles.pop();
  }
});

test('participant result returns only own position in the same deduplicated active queue', () => {
  const rows = [
    row('registered', 'registered@example.test', 'waiting', 11),
    row('first', 'first@example.test', 'waiting', 12),
    row('first-again', 'FIRST@example.test', 'notified', 13),
    row('granted', 'granted@example.test', 'waiting', 14),
    row('own', 'my-email@example.test', 'waiting', 15),
  ];
  const queue = buildWaitlistQueue(rows, new Set(['registered@example.test']), [{ waitlist_id: 'granted', consumed_team_id: null }]);
  assert.deepEqual(ownWaitlistStatus(queue, ' MY-EMAIL@example.test '), { status: 'waiting', position: 2 });
  assert.deepEqual(ownWaitlistStatus(queue, 'registered@example.test'), { status: 'registered' });
  assert.deepEqual(ownWaitlistStatus(queue, 'granted@example.test'), { status: 'closed' });
  assert.equal(ownWaitlistStatus(queue, 'not-in-queue@example.test'), null);
});
