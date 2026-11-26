import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { mockStorage } from '../src/services/supabase.ts';

test('only paid squad members can request accommodation and only admins can review it', async () => {
  const admin = 'test-admin-token-for-accommodation-flow';
  const env = {
    ENVIRONMENT: 'test', USE_MOCK_STORAGE: 'true', ALLOW_MOCK_FOR_TESTS: 'true',
    EDITION_SLUG: '2026', ADMIN_API_TOKEN: admin,
  };
  const captain = { id: 'stay-captain', email: 'stay@test.example', fullName: 'Stay Captain', role: 'captain' };
  const outsider = { id: 'stay-outsider', email: 'outsider@test.example', fullName: 'Other Participant', role: 'participant' };
  const squad = {
    id: crypto.randomUUID(), edition_slug: '2026', captain_user_id: captain.id,
    captain_email: captain.email, status: 'pending_payment', amount_paid: 0,
  };
  mockStorage.users.push(captain, outsider);
  mockStorage.profiles.push(captain, outsider);
  mockStorage.teams.push(squad);
  mockStorage.participants.push({ id: 'stay-member', team_id: squad.id, email: captain.email, name: captain.fullName, is_captain: true, phone: '9876543210' });
  const call = (path, method = 'GET', body, token = 'mock-jwt-stay-captain') => app.request(path, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }, env);

  const squadPath = '/api/squad/accommodation';
  const adminPath = '/api/admin/accommodation';
  const reviewPath = `${adminPath}/${squad.id}`;
  const input = {
    origin: 'Hyderabad', memberIds: ['stay-member'], contactId: 'stay-member',
    arrivalWindow: '09_12', needs: 'Step-free access',
  };
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
  squad.status = 'confirmed';
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
  squad.amount_paid = 499;
  assert.equal((await call(squadPath, 'POST', { ...input, memberIds: ['stay-member', 'outsider'] })).status, 400);
  assert.equal((await call(squadPath, 'POST', { ...input, contactId: 'outsider' })).status, 400);
  assert.equal((await call(squadPath, 'POST', { ...input, memberIds: ['stay-member', 'stay-member'] })).status, 400);
  assert.equal((await call(squadPath, 'GET', undefined, 'mock-jwt-stay-outsider')).status, 404);
  const { roster } = await (await call(squadPath)).json();
  assert.deepEqual(roster, [{ id: 'stay-member', name: 'Stay Captain', isCaptain: true }]);
  assert.equal((await call(adminPath)).status, 403);
  assert.equal((await call(reviewPath, 'PATCH', { status: 'approved', expectedStatus: 'pending' })).status, 403);

  let response = await call(squadPath, 'POST', input);
  assert.equal(response.status, 200);
  const { request } = await response.json();
  assert.equal(request.status, 'pending');
  assert.equal(request.places, 1);
  assert.equal(request.details.contactName, 'Stay Captain');
  assert.equal(request.details.needs, input.needs);
  assert.equal(request.contact_phone, undefined);
  response = await call(squadPath, 'POST', { ...input, origin: 'Different city' });
  assert.deepEqual((await response.json()).request, request);
  response = await call(adminPath, 'GET', undefined, admin);
  assert.equal((await response.json()).requests.find((row) => row.team_id === squad.id).contact_phone, '9876543210');

  response = await call(reviewPath, 'PATCH', { status: 'on_hold', expectedStatus: 'pending' }, admin);
  assert.equal(response.status, 200);
  assert.equal((await (await call(squadPath)).json()).request.status, 'on_hold');
  assert.equal((await call(reviewPath, 'PATCH', { status: 'approved', expectedStatus: 'pending' }, admin)).status, 409);
  assert.equal((await call(reviewPath, 'PATCH', { status: 'approved', expectedStatus: 'on_hold' }, admin)).status, 200);
  assert.equal((await (await call(squadPath)).json()).request.status, 'approved');

  squad.amount_paid = 0;
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
});
