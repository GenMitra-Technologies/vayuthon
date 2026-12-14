import assert from 'node:assert/strict';
import test from 'node:test';
import { requireAuth } from '../src/middleware/auth.ts';
import { DatabaseService } from '../src/services/supabase.ts';
import { readAllPages } from '../src/services/paged-query.ts';
import { csvCell } from '../src/utils/csv.ts';

test('reads the complete roster even when the database returns smaller pages', async () => {
  const roster = Array.from({ length: 1005 }, (_, id) => ({ id }));
  const offsets = [];
  const rows = await readAllPages(async (from, to) => {
    assert.ok(from < roster.length);
    offsets.push(from);
    return { data: roster.slice(from, Math.min(to + 1, from + 100)), count: from === 0 ? roster.length : null, error: null };
  }, 'registrations');
  assert.deepEqual(rows, roster);
  assert.equal(offsets.at(-1), 1000);
});

test('CSV serialization preserves delimiters and treats formula-like text as text', () => {
  assert.equal(csvCell('A, "B"\nC'), '"A, ""B""\nC"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(-1), '"-1"');
  assert.equal(csvCell('  =formula'), "\"'  =formula\"");
});

test('a failed session lookup returns a retryable response and keeps protected data closed', async (t) => {
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => { throw new Error('Unavailable'); });
  const { Hono } = await import('hono');
  const app = new Hono();
  app.get('/me', requireAuth(), (c) => c.text('private'));
  const res = await app.request('/me', { headers: { Authorization: 'Bearer local-test-session' } }, {
    USE_MOCK_STORAGE: 'true',
    ALLOW_MOCK_FOR_TESTS: 'true',
  });
  assert.equal(res.status, 503);
});

test('the admin overview uses edition-scoped rows and returns the full count with a short recent list', async (t) => {
  const { adminRouter } = await import('../src/routes/admin.ts');
  const { mockStorage } = await import('../src/services/supabase.ts');
  t.mock.method(DatabaseService.prototype, 'getUserByToken', async () => ({
    id: 'admin', email: 'admin@example.test', fullName: 'Admin', role: 'admin',
  }));
  mockStorage.teams = [
    ...Array.from({ length: 7 }, (_, index) => ({
      id: `in-edition-${index}`, edition_slug: 'test-edition', team_name: `Squad ${index}`,
      status: 'confirmed', solution_medium: 'software', created_at: '2026-11-22T00:00:00Z',
    })),
    { id: 'other-edition', edition_slug: '2026', team_name: 'Older squad' },
  ];
  const waitlist = [
    { id: 'old', email: 'still@example.test', status: 'notified' },
    { id: 'new', email: ' STILL@example.test ', status: 'waiting' },
    { id: 'registered', email: 'captain@example.test', status: 'waiting' },
    { id: 'grant', email: 'granted@example.test', status: 'waiting' },
    { id: 'closed', email: 'cancelled@example.test', status: 'cancelled' },
  ];
  t.mock.method(DatabaseService.prototype, 'getWaitlist', async (edition, allPages) => {
    assert.equal(edition, 'test-edition');
    assert.equal(allPages, true);
    return waitlist;
  });
  t.mock.method(DatabaseService.prototype, 'getRegistrationFollowUpAccounts', async () => ({
    pendingSquadAccounts: [], registeredEmails: new Set(['captain@example.test']),
  }));
  t.mock.method(DatabaseService.prototype, 'waitlistCaptainGrants', async () => [{ waitlist_id: 'grant', consumed_team_id: null }]);
  const res = await adminRouter.request('/registrations?view=overview', {
    headers: { Authorization: 'Bearer local-test-session' },
  }, { USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true', EDITION_SLUG: 'test-edition' });
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.summary.totalSquads, 7);
  assert.equal(result.summary.confirmedCount, 7);
  assert.equal(result.teams.length, 4);
  assert.equal(result.requestCounts.waitlistActive, 1);
  assert.ok(!JSON.stringify(result).includes('still@example.test'));
  assert.ok(result.teams.every((team) => team.id.startsWith('in-edition-')));
});
