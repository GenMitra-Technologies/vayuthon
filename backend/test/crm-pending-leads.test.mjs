import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPendingCrmLeads } from '../src/services/database/payments.ts';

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
