import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPendingCrmLeads, PaymentsService } from '../src/services/database/payments.ts';

test('CRM excludes registered members and lists unpaid squads only once', () => {
  const profiles = [
    { id: 'a', role: 'captain', email: 'a@example.com' },
    { id: 'b', role: 'participant', email: 'B@example.com' },
    { id: 'c', role: 'captain' },
    { id: 'd', role: 'participant' },
    { id: 'e', role: 'admin' },
    { id: 'f', role: 'captain' },
  ];
  const teams = [
    { id: 'paid', status: 'confirmed', captain_user_id: 'a' },
    { id: 'pending', status: 'pending_payment', captain_user_id: 'c' },
    { id: 'stale', status: 'pending_payment', captain_user_id: 'f', payments: [{ status: 'success' }] },
  ];
  const members = [{ team_id: 'paid', email: 'b@example.com' }, { team_id: 'pending', name: 'Searchable member' }];
  const notes = [{ team_id: 'pending', notes: [{ note: 'Keep history' }] }];
  const result = buildPendingCrmLeads(profiles, teams, members, notes, []);
  assert.deepEqual(result.map(row => row.id).sort(), ['pending', 'user:d']);
  assert.equal(result.find(row => row.id === 'pending').notes[0].note, 'Keep history');
  assert.deepEqual(buildPendingCrmLeads(profiles, teams, members, notes, [], 'searchable').map(row => row.id), ['pending']);
});

test('CRM only fetches notes for leads on the current page', async () => {
  const notesReads = [];
  const saved = { id: 'd', status: 'pending_payment', team_name: 'Saved Squad', created_at: '2026-12-03', payments: [] };
  const data = {
    profiles: [
      { id: 'b', role: 'participant', created_at: '2026-12-05' },
      { id: 'a', role: 'captain', created_at: '2026-12-04' },
    ],
    teams: [{ id: 'c', status: 'pending_payment', created_at: '2026-12-06', payments: [{ status: 'created' }] }, saved],
    participants: [],
  };
  const client = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        in(field, ids) {
          if (!table.startsWith('helpdesk_')) return this;
          notesReads.push([table, field, ids]);
          return Promise.resolve({ data: ids.map(id => ({ [field]: id, notes: [{ note: id }] })), error: null });
        },
        range() { return Promise.resolve({ data: data[table], error: null }); },
      };
    },
  };
  const service = new PaymentsService({ isLive: true, client, assertCanExecute() {} }, {});
  const firstPage = await service.listHelpdeskLeads('2026', '', 2, 1);
  assert.deepEqual(firstPage.leads.map(lead => [lead.id, lead.notes[0].note]), [['c', 'c'], ['user:b', 'b']]);
  assert.deepEqual([firstPage.total, firstPage.page, firstPage.totalPages], [4, 1, 2]);
  assert.deepEqual(notesReads, [['helpdesk_leads', 'team_id', ['c']], ['helpdesk_user_leads', 'user_id', ['b']]]);

  notesReads.length = 0;
  const secondPage = await service.listHelpdeskLeads('2026', '', 2, 2);
  assert.deepEqual(secondPage.leads.map(lead => [lead.id, lead.notes[0].note]), [['user:a', 'a'], ['d', 'd']]);
  assert.deepEqual(notesReads, [['helpdesk_leads', 'team_id', ['d']], ['helpdesk_user_leads', 'user_id', ['a']]]);

  notesReads.length = 0;
  assert.deepEqual((await service.listHelpdeskLeads('2026', 'no match', 2, 1)).leads, []);
  assert.deepEqual(notesReads, []);

  notesReads.length = 0;
  const createdPage = await service.listHelpdeskLeads('2026', 'saved', 1, 2, 'squad_created');
  assert.deepEqual([createdPage.total, createdPage.page, createdPage.totalPages], [1, 1, 1]);
  assert.deepEqual(createdPage.leads.map(({ id, registration_stage, notes }) => [id, registration_stage, notes[0].note]), [['d', 'squad_created', 'd']]);
  assert.deepEqual(notesReads, [['helpdesk_leads', 'team_id', ['d']]]);
  saved.payments.push({ status: 'created' });
  assert.deepEqual((await service.listHelpdeskLeads('2026', 'saved', 1, 1, 'squad_created')).leads, []);
  const moved = await service.listHelpdeskLeads('2026', 'saved', 1, 1, 'payment_pending');
  assert.deepEqual(moved.leads.map(({ id, registration_stage, notes }) => [id, registration_stage, notes[0].note]), [['d', 'payment_pending', 'd']]);
});

for (const { kind, fn, key } of [
  { kind: 'squad', fn: 'updateHelpdeskLead', key: 'team_id' },
  { kind: 'account', fn: 'updateHelpdeskUserLead', key: 'user_id' },
]) {
  test(`CRM keeps both ${kind} notes when two saves overlap`, async () => {
    let row = null;
    let duplicateInserts = 0;
    let changedRows = 0;
    const client = {
      from(table) {
        let op = 'read';
        let changes;
        const filters = {};
        const matches = () => row && Object.entries(filters).every(([field, value]) => row[field] === value);
        return {
          select() { return this; },
          eq(field, value) { filters[field] = value; return this; },
          in() { return this; },
          insert(fields) { changes = fields; return this; },
          update(fields) { op = 'update'; changes = fields; return this; },
          async single() {
            if (row) {
              duplicateInserts++;
              return { data: null, error: { code: '23505', message: 'duplicate key' } };
            }
            row = { notes: [], ...changes };
            return { data: structuredClone(row), error: null };
          },
          async maybeSingle() {
            if (table === 'profiles') return { data: { id: filters.id }, error: null };
            if (op === 'update') {
              if (!matches()) {
                changedRows++;
                return { data: null, error: null };
              }
              row = { ...row, ...changes };
            }
            return { data: matches() || op === 'update' ? structuredClone(row) : null, error: null };
          },
        };
      },
    };
    const service = new PaymentsService({ isLive: true, client, assertCanExecute() {} }, {});
    const save = (actor, note, stage = 'contacted') => service[fn]('lead', actor, { stage, nextFollowUpAt: null, note });
    await Promise.all([save('a', 'one'), save('b', 'two')]);
    assert.equal(duplicateInserts, 1);
    assert.equal(row[key], 'lead');
    assert.deepEqual(row.notes.map(n => n.note).sort(), ['one', 'two']);

    const firstVersion = row.updated_at;
    await Promise.all([save('a', 'three'), save('b', 'four')]);
    assert.equal(changedRows, 1);
    assert.ok(Date.parse(row.updated_at) >= Date.parse(firstVersion) + 2);
    assert.deepEqual(row.notes.map(n => n.note).sort(), ['four', 'one', 'three', 'two']);
    assert.equal(new Set(row.notes.map(n => n.id)).size, 4);
    await Promise.all([save('a', undefined, 'interested'), save('b', 'five')]);
    assert.deepEqual(row.notes.map(n => n.note).sort(), ['five', 'four', 'one', 'three', 'two']);
  });
}

test('registration stages distinguish saved squads, current attempts and historic checkouts', () => {
  const teams = [
    { id: 'saved', status: 'pending_payment', checkout_started_at: '2026-12-01' },
    { id: 'retired', status: 'pending_payment', payments: [{ status: 'failed', plan_change_retired_at: '2026-12-09' }] },
    { id: 'upgrade-only', status: 'pending_payment', payments: [{ status: 'created', upgrade_for_plan: 'team_pass_meals' }] },
    { id: 'started', status: 'pending_payment', payments: [{ status: 'created' }] },
    { id: 'retry', status: 'pending_payment', payments: [{ status: 'failed' }] },
    { id: 'draft', status: 'draft' },
    { id: 'waitlisted', status: 'waitlisted' },
    { id: 'paid', status: 'pending_payment', payments: [{ status: 'success' }] },
  ];
  const actual = Object.fromEntries(buildPendingCrmLeads([{ id: 'account', role: 'captain' }], teams, [], [], []).map(row => [row.id, row.registration_stage]));
  assert.deepEqual(actual, {
    saved: 'squad_created', retired: 'squad_created', 'upgrade-only': 'squad_created',
    started: 'payment_pending', retry: 'payment_pending', 'user:account': 'squad_pending',
    draft: 'squad_incomplete', waitlisted: 'waitlisted',
  });
});
