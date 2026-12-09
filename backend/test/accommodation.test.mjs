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
  const teammate = { id: 'stay-teammate', email: 'teammate@test.example', fullName: 'Travel Teammate', role: 'captain' };
  const squad = {
    id: crypto.randomUUID(), edition_slug: '2026', captain_user_id: captain.id,
    team_name: 'Stay Squad', captain_email: captain.email, status: 'pending_payment', amount_paid: 0,
  };
  mockStorage.users.push(captain, outsider, teammate);
  mockStorage.profiles.push(captain, outsider, teammate);
  mockStorage.teams.push(squad);
  mockStorage.participants.push({ id: 'stay-member', team_id: squad.id, email: captain.email, name: captain.fullName, is_captain: true, phone: '9876543210' });
  const call = (path, method = 'GET', body, token = 'mock-jwt-stay-captain') => app.request(path, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }, env);

  const squadPath = '/api/squad/accommodation';
  const adminPath = '/api/admin/accommodation';
  const reviewPath = `${adminPath}/${squad.id}`;
  const remarkPath = `${reviewPath}/remark`;
  const input = {
    origin: 'Hyderabad', memberIds: ['stay-member'], contactId: 'stay-member',
    arrivalWindow: '09_12', needs: 'Step-free access', outstation: true, college: 'Test College',
    boys: 1, girls: 0, checkInDate: '18 December 2026', hasMinors: true, guardianPermission: true, consentVersion: '2026-11-27',
    acknowledgments: { rules: true, availability: true, bringables: true, belongings: true, contact: true },
  };
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
  squad.status = 'confirmed';
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
  squad.amount_paid = 499;
  const saveWindow = (enabled, deadline) => call('/api/admin/config', 'PATCH', {
    accommodation_requests_enabled: enabled, accommodation_requests_close_at: deadline,
  }, admin);
  assert.equal((await saveWindow('false', null)).status, 400);
  assert.equal((await saveWindow(true, 'invalid')).status, 400);
  for (const [enabled, deadline] of [[false, '2099-12-01T18:00'], [true, '2000-12-01T18:00']]) {
    assert.equal((await saveWindow(enabled, deadline)).status, 200);
    assert.equal((await (await call(squadPath)).json()).requestsOpen, false);
    const blocked = await call(squadPath, 'POST', input);
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).error, 'Accommodation requests are closed.');
  }
  const scheduled = await saveWindow(true, '2099-12-01T18:00');
  assert.equal(scheduled.status, 200);
  assert.equal((await scheduled.json()).config.accommodation_requests_close_at, '2099-12-01T12:30:00.000Z');
  assert.equal((await (await call(squadPath)).json()).requestsOpen, true);
  assert.equal((await call(squadPath, 'POST', { ...input, outstation: false })).status, 400);
  const badCounts = await call(squadPath, 'POST', { ...input, boys: 2 });
  assert.equal(badCounts.status, 400);
  assert.match((await badCounts.json()).error, /Room counts must add up/);
  const badDate = await call(squadPath, 'POST', { ...input, checkInDate: '19 December 2026' });
  assert.equal(badDate.status, 400);
  assert.match((await badDate.json()).error, /18 December 2026/);
  const blankCollege = await call(squadPath, 'POST', { ...input, college: '   ' });
  assert.equal(blankCollege.status, 400);
  assert.match((await blankCollege.json()).error, /college name/);
  assert.equal((await call(squadPath, 'POST', { ...input, guardianPermission: false })).status, 400);
  for (const key of Object.keys(input.acknowledgments)) {
    const acknowledgments = { ...input.acknowledgments, [key]: false };
    assert.equal((await call(squadPath, 'POST', { ...input, acknowledgments })).status, 400);
  }
  assert.equal((await (await call(squadPath)).json()).request, null);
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
  assert.equal(request.consent, undefined);
  assert.equal(request.details.boys, 1);
  response = await call(squadPath, 'POST', { ...input, origin: 'Different city' });
  assert.deepEqual((await response.json()).request, request);
  assert.equal((await saveWindow(true, '2000-12-01T18:00')).status, 200);
  response = await call(adminPath, 'GET', undefined, admin);
  const row = (await response.json()).requests.find((row) => row.team_id === squad.id);
  assert.equal(row.contact_phone, '9876543210');
  assert.equal(row.consent.teamName, squad.team_name);
  assert.equal(row.consent.participantName, captain.fullName);
  assert.equal(row.consent.acceptedAt, request.created_at);
  assert.equal(row.consent.boys, 1);
  assert.equal(row.consent.girls, 0);
  assert.deepEqual(row.consent.acknowledgments, input.acknowledgments);

  mockStorage.participants.push({ id: 'stay-teammate-member', team_id: squad.id, email: teammate.email, user_id: teammate.id, name: teammate.fullName });
  const remark = { remark: '  Report at the west entrance.  ', expectedRevision: 0 };
  assert.equal((await call(remarkPath, 'PATCH', remark)).status, 403);
  assert.equal((await call(remarkPath, 'PATCH', { ...remark, remark: ' ' }, admin)).status, 400);
  assert.equal((await call(remarkPath, 'PATCH', { ...remark, remark: 'a'.repeat(1001) }, admin)).status, 400);
  assert.equal((await call(remarkPath, 'PATCH', { ...remark, status: 'approved' }, admin)).status, 400);
  response = await call(remarkPath, 'PATCH', remark, admin);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const noted = (await response.json()).request;
  assert.equal(noted.captain_remark, 'Report at the west entrance.');
  assert.equal(noted.captain_remark_revision, 1);
  assert.equal(noted.status, 'pending');
  assert.equal((await call(remarkPath, 'PATCH', { ...remark, remark: 'Overwriting stale' }, admin)).status, 409);
  assert.equal((await call(remarkPath, 'PATCH', { remark: 'Check in at the west entrance.', expectedRevision: 1 }, admin)).status, 200);
  const ownRequest = (await (await call(squadPath)).json()).request;
  assert.equal(ownRequest.captain_remark, 'Check in at the west entrance.');
  assert.equal(ownRequest.captain_remark_revision, undefined);
  assert.equal(ownRequest.consent, undefined);
  const teammateRequest = (await (await call(squadPath, 'GET', undefined, 'mock-jwt-stay-teammate')).json()).request;
  assert.equal(teammateRequest.status, 'pending');
  assert.equal(teammateRequest.captain_remark, undefined);
  squad.captain_user_id = null;
  assert.equal((await (await call(squadPath)).json()).request.captain_remark, ownRequest.captain_remark);
  squad.captain_user_id = teammate.id;
  assert.equal((await (await call(squadPath)).json()).request.captain_remark, undefined);
  assert.equal((await (await call(squadPath, 'GET', undefined, 'mock-jwt-stay-teammate')).json()).request.captain_remark, undefined);
  squad.captain_user_id = captain.id;
  const anotherEdition = await app.request(remarkPath, {
    method: 'PATCH', headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...remark, expectedRevision: 2 }),
  }, { ...env, EDITION_SLUG: '2025' });
  assert.equal(anotherEdition.status, 409);

  response = await call(reviewPath, 'PATCH', { status: 'on_hold', expectedStatus: 'pending' }, admin);
  assert.equal(response.status, 200);
  assert.equal((await (await call(squadPath)).json()).request.status, 'on_hold');
  assert.equal((await call(reviewPath, 'PATCH', { status: 'approved', expectedStatus: 'pending' }, admin)).status, 409);
  assert.equal((await call(reviewPath, 'PATCH', { status: 'approved', expectedStatus: 'on_hold' }, admin)).status, 200);
  assert.equal((await (await call(squadPath)).json()).request.status, 'approved');
  assert.equal((await (await call(squadPath)).json()).request.captain_remark, ownRequest.captain_remark);

  assert.equal((await saveWindow(true, null)).status, 200);
  assert.equal((await (await call(squadPath)).json()).requestsOpen, true);
  squad.amount_paid = 0;
  assert.equal((await call(squadPath, 'POST', input)).status, 403);
});
