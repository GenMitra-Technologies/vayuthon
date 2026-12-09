import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCrmManagerReport } from '../src/services/crm-manager-report.ts';
import { PaymentsService } from '../src/services/database/payments.ts';
import { mockStorage } from '../src/services/database/mock-storage.ts';

test('CRM manager report counts distinct squads and recorded original checkouts, not member or upgrade rows', () => {
  const confirmed = { id: 'paid', status: 'confirmed', referrer_type: 'squad',
    payments: [{ provider: 'cashfree', status: 'success' }, { provider: 'razorpay', status: 'created' }] };
  const report = summarizeCrmManagerReport([
    confirmed, confirmed,
    { id: 'free', status: 'checked_in', referrer_type: 'student_ambassador' },
    { id: 'unconfirmed', status: 'pending_payment', referred_by_code: 'fixture', payments: [{ provider: 'cashfree', status: 'success' }] },
    { id: 'upgrade', status: 'pending_payment', payments: [{ provider: 'razorpay', status: 'success', upgrade_for_plan: 'team_pass_meals' }] },
    { id: 'cancelled', status: 'cancelled', payments: [{ provider: 'cashfree', status: 'success' }] },
  ], [], []);
  assert.deepEqual(report.squads, { total: 4, onlineCheckout: 2, confirmed: 2, checkoutConfirmed: 1, paymentReview: 1 });
  assert.deepEqual(report.referrals.map(({ type, squads, confirmed }) => [type, squads, confirmed]), [
    ['none', 1, 0], ['other', 1, 0], ['squad', 1, 1], ['student_ambassador', 1, 1],
  ]);
  assert.ok(!JSON.stringify(report).includes('fixture'));
});

test('CRM manager report uses IST callbacks, distinct staff IDs, and only recorded age timestamps', () => {
  const now = new Date('2026-12-09T18:31:00Z');
  const leads = [
    { registration_stage: 'squad_pending', stage_since: '2026-12-09T08:31:00Z', lead: { owner_id: 'agent-1', next_follow_up_at: '2026-12-10', follow_up_time: '00:00' } },
    { registration_stage: 'squad_pending', stage_since: '2026-12-08T12:31:00Z', lead: { owner_id: 'agent-2', next_follow_up_at: '2026-12-09' } },
    { registration_stage: 'squad_pending', lead: { next_follow_up_at: '2026-12-09' } },
    { registration_stage: 'squad_pending', lead: { next_follow_up_at: '2026-12-10' } },
    { registration_stage: 'squad_pending', lead: { stage: 'not_interested', next_follow_up_at: '2026-12-09' } },
  ];
  const r = summarizeCrmManagerReport([], leads, [{ id: 'agent-1', name: 'Shared Name' }, { id: 'agent-2', name: 'Shared Name' }], now);
  assert.deepEqual(r.stages.find(row => row.stage === 'squad_pending'), { stage: 'squad_pending', count: 4, timedCount: 2, medianAgeHours: 20 });
  assert.equal(r.overdue.total, 3);
  assert.deepEqual(r.overdue.byOwner.map(({ key, count }) => [key, count]), [['agent-1', 1], ['agent-2', 1], ['unassigned', 1]]);
});

test('CRM manager service keeps a captain’s due date after squad creation and omits lead contacts and notes', async () => {
  const saved = { ...mockStorage };
  try {
    mockStorage.profiles = [
      { id: 'captain', role: 'captain', full_name: 'Hidden captain', email: 'captain@example.test', created_at: '2026-12-01' },
      { id: 'member', role: 'participant', email: 'member@example.test', created_at: '2026-12-01' },
      { id: 'owner', role: 'helpdesk', full_name: 'Fixture Owner' },
    ];
    mockStorage.teams = [{ id: 'one', edition_slug: '2026', status: 'pending_payment', captain_user_id: 'captain', created_at: '2026-12-03' }];
    mockStorage.participants = [{ id: 'member-row', edition_slug: '2026', team_id: 'one', user_id: 'member', email: 'member@example.test' }];
    mockStorage.payments = [];
    mockStorage.helpdeskLeadNotes = [];
    mockStorage.helpdeskUserLeadNotes = [{ user_id: 'captain', owner_id: 'owner', next_follow_up_at: '2026-12-01', notes: [{ note: 'Private note fixture' }] }];
    const service = new PaymentsService({ isLive: false, assertCanExecute() {} }, {});
    const report = await service.getCrmManagerReport('2026');
    assert.equal(report.squads.total, 1);
    assert.equal(report.stages.find(x => x.stage === 'squad_created').count, 1);
    assert.equal(report.stages.find(x => x.stage === 'squad_pending').count, 0);
    assert.deepEqual(report.overdue.byOwner, [{ key: 'owner', label: 'Fixture Owner', count: 1 }]);
    assert.doesNotMatch(JSON.stringify(report), /Hidden captain|captain@example|member@example|Private note fixture/);
  } finally { Object.assign(mockStorage, saved); }
});

test('CRM manager API is admin-only, scoped to the event, and not cacheable', async () => {
  const { Hono } = await import('hono');
  const { adminRouter } = await import('../src/routes/admin.ts');
  const { DatabaseService } = await import('../src/services/supabase.ts');
  const p = DatabaseService.prototype;
  const original = Object.fromEntries(['getUserByToken', 'getRoleGrants', 'getCrmManagerReport'].map(key => [key, p[key]]));
  const editions = [];
  p.getUserByToken = async role => ({ id: 'fixture', role, email: 'fixture@example.test', fullName: 'Fixture' });
  p.getRoleGrants = async () => [];
  p.getCrmManagerReport = async edition => {
    editions.push(edition);
    if (edition === 'unavailable') throw new Error('database outage');
    return summarizeCrmManagerReport([], [], []);
  };
  try {
    const app = new Hono().route('/api/admin', adminRouter);
    const request = (role, edition = '2026') => app.request('/api/admin/crm-manager-report',
      { headers: role ? { Authorization: `Bearer ${role}` } : {} }, { ENVIRONMENT: 'test', EDITION_SLUG: edition });
    assert.equal((await request()).status, 401);
    assert.equal((await request('helpdesk')).status, 403);
    assert.equal((await request('participant')).status, 403);
    assert.deepEqual(editions, []);
    const response = await request('admin');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(editions, ['2026']);
    assert.equal((await request('super_admin', 'unavailable')).status, 503);
  } finally { Object.assign(p, original); }
});
