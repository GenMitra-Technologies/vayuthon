import { grantFixtureConsent } from './fixtures/dpdp.mjs';
import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { mockStorage } from '../src/services/supabase.ts';
import { normalizeCollegeName } from '../src/services/leaderboard-service.ts';
import { invalidateLeaderboardCache } from '../src/routes/leaderboard.ts';
const request = app.request.bind(app);
app.request = (...args) => { grantFixtureConsent(mockStorage); return request(...args); };


const ADMIN_TOKEN = 'test-admin-secret-token-that-is-at-least-32-chars-long';

function createAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ADMIN_TOKEN}`,
  };
}

test('Leaderboard & Colleges Suite', async (t) => {
  const env = {
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: ADMIN_TOKEN,
    ALLOW_SIMULATED_PAYMENTS: 'true',
    USE_MOCK_STORAGE: 'true',
    ENVIRONMENT: 'test', CONSENT_HASH_SALT: consentTestSalt,
  };

  // Reset relevant mockStorage
  mockStorage.participants = [];
  mockStorage.teams = [];
  mockStorage.leaderboardAuditLogs = [];
  mockStorage.leaderboardSnapshots = [];
  mockStorage.config.status = 'REGISTRATION_OPEN';
  mockStorage.config.public_checkout_enabled = true;
  mockStorage.config.registration_fee = 0;
  mockStorage.config.enabled_payment_gateways = ['razorpay', 'cashfree', 'free_exemption'];

  await t.test('1. Normalization helper handles punctuation, casing, and spaces', () => {
    assert.equal(
      normalizeCollegeName('Chalapathi Inst. of Eng. & Tech.'),
      'chalapathi inst of eng tech'
    );
    assert.equal(
      normalizeCollegeName("Vignan's University - Guntur"),
      'vignan s university guntur'
    );
  });

  await t.test('2. Public Typeahead GET /api/colleges returns approved colleges', async () => {
    const res = await app.request('/api/colleges?q=chalapathi', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.colleges.length >= 1);
    assert.equal(data.colleges[0].name, 'Chalapathi University');
  });

  await t.test('3. Registrant "My college isn\'t listed" creates pending college', async () => {
    const res = await app.request(
      '/api/colleges',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Narasaraopeta Engineering College',
          city: 'Narasaraopet',
          state: 'Andhra Pradesh',
        }),
      },
      env
    );
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(mockStorage.colleges.find(c => c.id === data.college.id).status, 'pending');

    // Pending college must NOT appear in public approved search
    const searchRes = await app.request('/api/colleges?q=Narasaraopeta', { method: 'GET' }, env);
    const searchData = await searchRes.json();
    assert.equal(searchData.colleges.length, 0);
  });

  await t.test('4. Admin can list, approve, and edit colleges', async () => {
    // List all colleges including pending
    const listRes = await app.request('/api/admin/colleges?status=pending', {
      method: 'GET',
      headers: createAuthHeaders(),
    }, env);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    const pending = listData.colleges.find((c) => c.name === 'Narasaraopeta Engineering College');
    assert.ok(pending);

    // Approve the pending college and set student strength
    const patchRes = await app.request(`/api/admin/colleges/${pending.id}`, {
      method: 'PATCH',
      headers: createAuthHeaders(),
      body: JSON.stringify({
        status: 'approved',
        studentStrength: 2500,
      }),
    }, env);
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.college.status, 'approved');
    assert.equal(patchData.college.size_category, 'large');

    // Now it appears in public typeahead
    const searchRes = await app.request('/api/colleges?q=Narasaraopeta', { method: 'GET' }, env);
    const searchData = await searchRes.json();
    assert.equal(searchData.colleges.length, 1);
  });

  await t.test('5. Mixed-college team credits each member to their respective college', async () => {
    // We have Chalapathi University (col-chalapathi-univ) and Bapatla Engineering College (col-bapatla-eng)
    // Register a 2-person squad where Member 1 is Chalapathi and Member 2 is Bapatla
    const regRes = await app.request(
      '/api/registrations',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamName: 'Cross Campus Innovators',
          plan: 'team_pass',
          problemStatementTitle: 'Multi-node telemetry mesh for agricultural sensing',
          solutionMedium: 'hybrid',
          theme: 'Agriculture & Rural Development',
          captainConsent: true, consents: requiredConsents,
          preferredProvider: 'razorpay',
          participants: [
            {
              name: 'Anil Kumar',
              email: 'anil@chalapathi.ac.in',
              phone: '9876543210',
              college: 'Chalapathi University',
              collegeId: 'col-chalapathi-univ',
              degree: 'B.Tech CSE',
              graduationYear: 2026,
              isCaptain: true,
            },
            {
              name: 'Bhavani Shankar',
              email: 'bhavani@bec.ac.in',
              phone: '9876543211',
              college: 'Bapatla Engineering College',
              collegeId: 'col-bapatla-eng',
              degree: 'B.Tech ECE',
              graduationYear: 2026,
              isCaptain: false,
            },
          ],
        }),
      },
      env
    );
    assert.ok(regRes.status === 200 || regRes.status === 201);

    // Both members should be auto-verified because of .ac.in email or test environment
    const chalapathiParticipant = mockStorage.participants.find((p) => p.email === 'anil@chalapathi.ac.in');
    const bapatlaParticipant = mockStorage.participants.find((p) => p.email === 'bhavani@bec.ac.in');
    assert.ok(chalapathiParticipant);
    assert.ok(bapatlaParticipant);
    assert.equal(chalapathiParticipant.college_id, 'col-chalapathi-univ');
    assert.equal(bapatlaParticipant.college_id, 'col-bapatla-eng');
    assert.equal(chalapathiParticipant.verification_status, 'verified');
    assert.equal(bapatlaParticipant.verification_status, 'verified');

    // Check leaderboard: both colleges should have exactly 1 verified builder and 1 point
    const lbRes = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    assert.equal(lbRes.status, 200);
    const lbData = await lbRes.json();
    assert.equal(lbData.success, true);

    const cRow = lbData.rankings.find((r) => r.college_id === 'col-chalapathi-univ');
    const bRow = lbData.rankings.find((r) => r.college_id === 'col-bapatla-eng');
    assert.ok(cRow);
    assert.ok(bRow);
    assert.equal(cRow.verified_participants, 1);
    assert.equal(cRow.score, 1);
    assert.equal(bRow.verified_participants, 1);
    assert.equal(bRow.score, 1);
  });

  await t.test('6. Unverified & Revoked registrations do NOT count towards points', async () => {
    // Add an unverified participant to Chalapathi
    mockStorage.participants.push({
      id: 'p_unverified_1',
      team_id: 'team_test_1',
      edition_slug: '2026',
      college_id: 'col-chalapathi-univ',
      college: 'Chalapathi University',
      name: 'Unverified Builder',
      email: 'unverified@test.com',
      verification_status: 'unverified',
      created_at: new Date().toISOString(),
    });

    const lbRes1 = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    const lbData1 = await lbRes1.json();
    const cRow1 = lbData1.rankings.find((r) => r.college_id === 'col-chalapathi-univ');
    // Still 1 point! Unverified does not increment score.
    assert.equal(cRow1.score, 1);
    assert.equal(cRow1.verified_participants, 1);

    // Revoke the original verified participant
    const chalapathiParticipant = mockStorage.participants.find((p) => p.email === 'anil@chalapathi.ac.in');
    const revokeRes = await app.request(
      `/api/admin/leaderboard/registrations/${chalapathiParticipant.id}/revoke`,
      {
        method: 'POST',
        headers: createAuthHeaders(),
        body: JSON.stringify({ reason: 'Duplicate invalid entry' }),
      },
      env
    );
    assert.equal(revokeRes.status, 200);

    // Now Chalapathi has 0 verified participants -> score drops to 0, below min_verified_to_appear (1)
    const lbRes2 = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    const lbData2 = await lbRes2.json();
    const cRow2 = lbData2.rankings.find((r) => r.college_id === 'col-chalapathi-univ');
    assert.equal(cRow2, undefined); // Dropped off

    // Restore participant
    await app.request(
      `/api/admin/leaderboard/registrations/${chalapathiParticipant.id}/restore`,
      {
        method: 'POST',
        headers: createAuthHeaders(),
        body: JSON.stringify({ reason: 'Identity verified' }),
      },
      env
    );
  });

  await t.test('7. Scoring formula: points for idea submission and attendance confirmation', async () => {
    // Add bonus points to Bapatla participant:
    // 1 verified participant (1 pt) + idea submitted (5 pts) + attendance confirmed (3 pts) = 9 pts
    const bapatlaParticipant = mockStorage.participants.find((p) => p.email === 'bhavani@bec.ac.in');
    bapatlaParticipant.idea_submitted = true;
    bapatlaParticipant.idea_submitted_at = new Date().toISOString();
    bapatlaParticipant.attendance_confirmed = true;
    invalidateLeaderboardCache();

    const lbRes = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    const lbData = await lbRes.json();
    const bRow = lbData.rankings.find((r) => r.college_id === 'col-bapatla-eng');
    assert.ok(bRow);
    assert.equal(bRow.verified_participants, 1);
    assert.equal(bRow.idea_submissions, 1);
    assert.equal(bRow.confirmed_attendances, 1);
    assert.equal(bRow.score, 9); // 1 + 5 + 3 = 9
    assert.equal(bRow.rank, 1);
  });

  await t.test('8. Tie-breaker: earliest timestamp ranks higher', async () => {
    // Create participant for RVR & JC with 9 points, but registered AFTER Bapatla
    mockStorage.participants.push({
      id: 'p_rvr_1',
      team_id: 'team_rvr_1',
      edition_slug: '2026',
      college_id: 'col-rvr-jc',
      college: 'R.V.R. & J.C. College of Engineering',
      name: 'RVR Builder',
      email: 'rvr@rvrjc.ac.in',
      verification_status: 'verified',
      verified_at: new Date(Date.now() + 10000).toISOString(),
      created_at: new Date(Date.now() + 10000).toISOString(),
      idea_submitted: true,
      idea_submitted_at: new Date(Date.now() + 10000).toISOString(),
      attendance_confirmed: true,
    });
    invalidateLeaderboardCache();

    const lbRes = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    const lbData = await lbRes.json();
    const bRow = lbData.rankings.find((r) => r.college_id === 'col-bapatla-eng');
    const rvrRow = lbData.rankings.find((r) => r.college_id === 'col-rvr-jc');

    assert.equal(bRow.score, 9);
    assert.equal(rvrRow.score, 9);
    // Bapatla registered first, so Bapatla is Rank 1, RVR is Rank 2
    assert.equal(bRow.rank, 1);
    assert.equal(rvrRow.rank, 2);
  });

  await t.test('9. Scopes: Large, Small, Per-Capita, Theme, and Rising', async () => {
    // Add small college participant: Andhra Loyola (col-andhra-loyo, strength 1800 -> small)
    mockStorage.participants.push({
      id: 'p_loyo_1',
      team_id: 'team_loyo_1',
      edition_slug: '2026',
      college_id: 'col-andhra-loyo',
      college: 'Andhra Loyola Institute of Engineering and Technology',
      name: 'Loyola Builder',
      email: 'loyola@aliet.ac.in',
      theme: 'Robotics & Drones',
      verification_status: 'verified',
      verified_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    });

    // Test Small colleges scope
    const smallRes = await app.request('/api/leaderboard?scope=small', { method: 'GET' }, env);
    const smallData = await smallRes.json();
    assert.ok(smallData.rankings.some((r) => r.college_id === 'col-andhra-loyo'));
    assert.ok(!smallData.rankings.some((r) => r.college_id === 'col-bapatla-eng')); // Bapatla is large (3000)

    // Test Large colleges scope
    const largeRes = await app.request('/api/leaderboard?scope=large', { method: 'GET' }, env);
    const largeData = await largeRes.json();
    assert.ok(largeData.rankings.some((r) => r.college_id === 'col-bapatla-eng'));
    assert.ok(!largeData.rankings.some((r) => r.college_id === 'col-andhra-loyo'));

    // Test Per Capita scope
    const pcRes = await app.request('/api/leaderboard?scope=per_capita', { method: 'GET' }, env);
    const pcData = await pcRes.json();
    assert.ok(pcData.rankings.length >= 1);
    assert.ok(pcData.rankings[0].per_capita > 0);

    // Test Theme scope (Robotics & Drones)
    const themeRes = await app.request('/api/leaderboard?scope=theme&theme=Robotics%20%26%20Drones', { method: 'GET' }, env);
    const themeData = await themeRes.json();
    assert.equal(themeData.rankings.length, 1);
    assert.equal(themeData.rankings[0].college_id, 'col-andhra-loyo');
  });

  await t.test('10. Admin duplicate college merge repoints participants and combines aliases', async () => {
    // Create duplicate college "Chalapathi Inst. of Tech"
    const dupRes = await app.request('/api/admin/colleges', {
      method: 'POST',
      headers: createAuthHeaders(),
      body: JSON.stringify({
        name: 'Chalapathi Inst. of Tech',
        city: 'Guntur',
        aliases: ['CIT Guntur'],
      }),
    }, env);
    const dupData = await dupRes.json();
    const dupId = dupData.college.id;

    // Add a participant under the duplicate college
    mockStorage.participants.push({
      id: 'p_dup_member',
      team_id: 'team_dup_1',
      edition_slug: '2026',
      college_id: dupId,
      college: 'Chalapathi Inst. of Tech',
      name: 'Duplicate College Builder',
      email: 'dup@cit.edu',
      verification_status: 'verified',
      verified_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    });

    // Merge duplicate into primary Chalapathi University (col-chalapathi-univ)
    const mergeRes = await app.request('/api/admin/colleges/merge', {
      method: 'POST',
      headers: createAuthHeaders(),
      body: JSON.stringify({
        sourceCollegeId: dupId,
        targetCollegeId: 'col-chalapathi-univ',
        reason: 'Consolidating duplicate campus registration',
      }),
    }, env);
    assert.equal(mergeRes.status, 200);

    // Verify participant now points to col-chalapathi-univ
    const updatedMember = mockStorage.participants.find((p) => p.id === 'p_dup_member');
    assert.equal(updatedMember.college_id, 'col-chalapathi-univ');

    // Verify source college is removed
    const sourceCol = mockStorage.colleges.find((c) => c.id === dupId);
    assert.equal(sourceCol, undefined);

    // Verify target has combined aliases
    const targetCol = mockStorage.colleges.find((c) => c.id === 'col-chalapathi-univ');
    assert.ok(targetCol.aliases.includes('Chalapathi Inst. of Tech'));
    assert.ok(targetCol.aliases.includes('CIT Guntur'));
  });

  await t.test('11. Snapshots, Rank deltas and Freeze mode', async () => {
    // Take a snapshot
    const snapRes = await app.request('/api/admin/leaderboard/snapshot?type=daily', {
      method: 'POST',
      headers: createAuthHeaders(),
    }, env);
    assert.equal(snapRes.status, 200);
    const snapData = await snapRes.json();
    assert.equal(snapData.success, true);
    assert.ok(mockStorage.leaderboardSnapshots.length >= 1);

    // Freeze leaderboard
    const freezeRes = await app.request('/api/admin/leaderboard/config', {
      method: 'PATCH',
      headers: createAuthHeaders(),
      body: JSON.stringify({ frozen: true }),
    }, env);
    assert.equal(freezeRes.status, 200);
    const freezeData = await freezeRes.json();
    assert.equal(freezeData.config.frozen, true);

    const publicRes = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    const publicData = await publicRes.json();
    assert.equal(publicData.isFrozen, true);

    // Unfreeze
    await app.request('/api/admin/leaderboard/config', {
      method: 'PATCH',
      headers: createAuthHeaders(),
      body: JSON.stringify({ frozen: false }),
    }, env);
  });

  await t.test('12. Bulk CSV Importer', async () => {
    const csvContent = `name,city,state,student_strength
Amrita Vishwa Vidyapeetham,Amaravati,Andhra Pradesh,3000
SRM University AP,Amaravati,Andhra Pradesh,7500
VIT-AP University,Amaravati,Andhra Pradesh,12000`;

    const importRes = await app.request('/api/admin/colleges/import', {
      method: 'POST',
      headers: createAuthHeaders(),
      body: JSON.stringify({ csvText: csvContent }),
    }, env);
    assert.equal(importRes.status, 200);
    const importData = await importRes.json();
    assert.equal(importData.success, true);
    assert.equal(importData.createdCount, 3);

    // Duplicate import should skip cleanly
    const reimportRes = await app.request('/api/admin/colleges/import', {
      method: 'POST',
      headers: createAuthHeaders(),
      body: JSON.stringify({ csvText: csvContent }),
    }, env);
    const reimportData = await reimportRes.json();
    assert.equal(reimportData.createdCount, 0);
    assert.equal(reimportData.skippedCount, 3);
  });
});
