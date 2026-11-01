import { grantFixtureConsent } from './fixtures/dpdp.mjs';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { invalidateLeaderboardCache } from '../src/routes/leaderboard.ts';
const request = app.request.bind(app);
app.request = (...args) => { grantFixtureConsent(mockStorage); return request(...args); };


describe('Partner College Recognition Programme & Awards Suite', () => {
  const adminToken = 'test-admin-secret-token-that-is-at-least-32-chars-long';
  const adminHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  const env = {
    EDITION_SLUG: '2026',
    ADMIN_API_TOKEN: adminToken,
    ALLOW_SIMULATED_PAYMENTS: 'true',
    USE_MOCK_STORAGE: 'true',
    ENVIRONMENT: 'test',
  };

  beforeEach(() => {
    invalidateLeaderboardCache();
    mockStorage.config.public_checkout_enabled = true;
    mockStorage.config.registration_fee = 0;
    mockStorage.leaderboardConfig.public_display_mode = 'recognition';
    mockStorage.leaderboardConfig.show_rank_numbers_in_top10 = true;
    mockStorage.leaderboardConfig.frozen = false;
  });

  test('1. Public API strictly caps results at 10 in recognition mode', async () => {
    // Populate at least 15 mock colleges with participants
    for (let i = 1; i <= 15; i++) {
      const colId = `col-test-rec-${i}`;
      const existing = mockStorage.colleges.find((c) => c.id === colId);
      if (!existing) {
        mockStorage.colleges.push({
          id: colId,
          name: `Recognition College ${i}`,
          normalized_name: `recognition college ${i}`,
          aliases: [],
          city: 'Guntur',
          state: 'Andhra Pradesh',
          student_strength: 2500,
          size_category: 'large',
          status: 'approved',
          partner_status: 'partner',
        });
      }
      // Add verified participants: college 1 gets 15, college 15 gets 1
      for (let j = 0; j < 16 - i; j++) {
        mockStorage.participants.push({
          id: `part-rec-${i}-${j}`,
          edition_slug: '2026',
          name: `Builder ${i}-${j}`,
          email: `builder-${i}-${j}@campus${i}.edu.in`,
          phone: `98765${String(i).padStart(2, '0')}${String(j).padStart(3, '0')}`,
          college: `Recognition College ${i}`,
          college_id: colId,
          verification_status: 'verified',
          verified_at: new Date(Date.now() - i * 1000).toISOString(),
        });
      }
    }

    invalidateLeaderboardCache();

    // Request public leaderboard in recognition mode
    const res = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.publicDisplayMode, 'recognition');
    // Public response MUST contain at most 10 items
    assert.ok(data.rankings.length <= 10, `Expected at most 10 rankings in public recognition mode, got ${data.rankings.length}`);
    assert.equal(data.rankings.length, 10);
    // Every item in top 10 has a positive tier_badge
    assert.ok(data.rankings[0].tier_badge, 'Rank 1 should have tier badge');

    // Partner wall must be included with alphabetical ordering and zero scores or ranks
    assert.ok(Array.isArray(data.partnerWall));
    assert.ok(data.partnerWall.length >= 15);
    data.partnerWall.forEach((p) => {
      assert.equal(p.score, undefined, 'Partner wall must never expose scores');
      assert.equal(p.rank, undefined, 'Partner wall must never expose ranks');
      assert.equal(p.verified_participants, undefined, 'Partner wall must never expose participant counts');
    });
  });

  test('2. Absence of rank data for non-top-10 colleges in public college details', async () => {
    // College #14 is outside the top 10
    const res = await app.request('/api/leaderboard/college/col-test-rec-14', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);

    const details = data.details || data.detail;
    // In recognition mode for non-admin viewers:
    assert.equal(details.rank_overall, null, 'Public endpoint must not reveal exact rank outside top 10');
    assert.equal(details.rank_size, null, 'Public endpoint must not reveal size rank outside top 10');
    assert.equal(details.rank_per_capita, null, 'Public endpoint must not reveal per capita rank outside top 10');
    assert.equal(details.points_to_next_rank, 0, 'Public endpoint must not show points deficit');
    assert.equal(details.next_rank_college_name, null, 'Public endpoint must not show next rank college name');
    assert.equal(details.recognition_status, 'Partner College');
  });

  test('3. Mode switching: full_ranking restores full ranks and recognition re-caps at 10', async () => {
    // Switch to full_ranking mode via admin
    const patchRes = await app.request(
      '/api/admin/leaderboard/config',
      {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ publicDisplayMode: 'full_ranking' }),
      },
      env
    );
    assert.equal(patchRes.status, 200);

    invalidateLeaderboardCache();

    // Public call now returns full ranking
    const fullRes = await app.request('/api/leaderboard?scope=overall&limit=50', { method: 'GET' }, env);
    assert.equal(fullRes.status, 200);
    const fullData = await fullRes.json();
    assert.equal(fullData.publicDisplayMode, 'full_ranking');
    assert.ok(fullData.rankings.length > 10, 'Full ranking mode should return more than 10 colleges');

    // Switch back to recognition mode
    const recRes = await app.request(
      '/api/admin/leaderboard/config',
      {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ publicDisplayMode: 'recognition' }),
      },
      env
    );
    assert.equal(recRes.status, 200);

    invalidateLeaderboardCache();

    // Verify it instantly caps back to 10
    const recCheck = await app.request('/api/leaderboard?scope=overall&limit=50', { method: 'GET' }, env);
    assert.equal(recCheck.status, 200);
    const recData = await recCheck.json();
    assert.equal(recData.publicDisplayMode, 'recognition');
    assert.equal(recData.rankings.length, 10);
  });

  test('4. Auto-award calculations & coverage view (colleges with 0 awards)', async () => {
    // Verify POST /api/admin/awards/calculate-auto & GET /api/admin/awards/calculate-auto
    const calcPostRes = await app.request('/api/admin/awards/calculate-auto', { method: 'POST', headers: adminHeaders }, env);
    assert.equal(calcPostRes.status, 200);
    const calcPostData = await calcPostRes.json();
    assert.equal(calcPostData.success, true);
    assert.ok(Array.isArray(calcPostData.results));

    const calcGetRes = await app.request('/api/admin/awards/calculate-auto', { method: 'GET', headers: adminHeaders }, env);
    assert.equal(calcGetRes.status, 200);

    const coverageRes = await app.request('/api/admin/awards/coverage', { headers: adminHeaders }, env);
    assert.equal(coverageRes.status, 200);
    const coverageData = await coverageRes.json();
    assert.equal(coverageData.success, true);
    assert.ok(Array.isArray(coverageData.coverage.coveredColleges));
    assert.ok(Array.isArray(coverageData.coverage.uncoveredColleges));
    assert.ok(typeof coverageData.coverage.coveragePercent === 'number');

    // Admin can assign a manual award to an uncovered college
    if (coverageData.coverage.uncoveredColleges.length > 0) {
      const targetCollege = coverageData.coverage.uncoveredColleges[0];
      const assignRes = await app.request(
        '/api/admin/awards/assign',
        {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            categoryId: 'outstanding-partner-college',
            collegeId: targetCollege.id,
            note: 'Recognized for active institutional faculty leadership.',
            published: false,
          }),
        },
        env
      );
      assert.equal(assignRes.status, 201);
    }
  });

  test('5. Partner onboarding flow & status transitions', async () => {
    // Verify GET /api/colleges/search
    const searchRes = await app.request('/api/colleges/search?q=Chalapathi', { method: 'GET' }, env);
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.equal(searchData.success, true);
    assert.ok(Array.isArray(searchData.colleges));

    const payload = {
      collegeName: 'Siddhartha Academy of Technology',
      city: 'Vijayawada',
      state: 'Andhra Pradesh',
      principalName: 'Dr. M. K. Rao',
      principalDesignation: 'Principal & Professor',
      coordinatorName: 'Prof. S. Lakshmi',
      coordinatorEmail: 'lakshmi@siddhartha.edu.in',
      coordinatorPhone: '9848012345',
      logoUrl: 'https://example.com/siddhartha-logo.png',
      logoConsent: true,
    };

    const onboardRes = await app.request(
      '/api/colleges/partner-onboard',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      env
    );
    assert.equal(onboardRes.status, 201);
    const onboardData = await onboardRes.json();
    assert.equal(onboardData.success, true);
    assert.ok(onboardData.college.id);
    assert.equal(onboardData.college.partner_status, 'interested');
    assert.equal(onboardData.college.coordinator_access_token, undefined);
    assert.equal(onboardData.submittedForReview, true);

    // Admin approves to 'partner'
    const approveRes = await app.request(
      `/api/admin/colleges/${onboardData.college.id}`,
      {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ partnerStatus: 'partner' }),
      },
      env
    );
    assert.equal(approveRes.status, 200);
    const approvedData = await approveRes.json();
    assert.equal(approvedData.college.partner_status, 'partner');
  });

  test('6. Private coordinator dashboard: isolated numbers, zero peer comparison', async () => {
    // Get coordinator token for Chalapathi University
    const chalapathi = mockStorage.colleges.find((c) => c.id === 'col-chalapathi-univ');
    assert.ok(chalapathi);
    const token = chalapathi.coordinator_access_token || 'coord-chalapathi-token';
    chalapathi.coordinator_access_token = token;

    const portalRes = await app.request('/api/colleges/portal', { method: 'GET', headers: { 'X-College-Token': token } }, env);
    assert.equal(portalRes.status, 200);
    const portalData = await portalRes.json();
    assert.equal(portalData.success, true);
    assert.equal(portalData.college.id, 'col-chalapathi-univ');
    assert.ok(typeof portalData.metrics.verifiedParticipants === 'number');
    assert.ok(typeof portalData.metrics.milestoneProgressPercent === 'number');
    assert.ok(portalData.themeBreakdown);

    // Strictly ensure no other colleges' scores or relative rankings are in the response
    assert.equal(portalData.ranks, undefined, 'Private portal must not leak rank positions');
    assert.equal(portalData.rank_overall, undefined, 'Private portal must not leak rank_overall');
    assert.equal(portalData.allColleges, undefined, 'Private portal must never return peer colleges');
  });

  test('7. Circular merge fields and OD note rendering endpoint', async () => {
    const kitRes = await app.request('/api/content/circular-kit', { method: 'GET' }, env);
    assert.equal(kitRes.status, 200);
    const kitData = await kitRes.json();
    assert.equal(kitData.success, true);
    assert.ok(kitData.circularTemplate.includes('{{college_name}}'));
    assert.ok(kitData.circularTemplate.includes('{{coordinator_name}}'));
    assert.ok(kitData.odNoteTemplate.includes('ON-DUTY (OD) ATTENDANCE REQUISITION NOTE'));
    assert.ok(kitData.messagePack.whatsAppText.includes('VAYUTHON 2026'));
  });

  test('8. Confidential internal ranking view (admin only)', async () => {
    // Non-admin request to internal route fails
    const unauthorizedRes = await app.request('/api/admin/leaderboard/internal', { method: 'GET' }, env);
    assert.equal(unauthorizedRes.status, 401);

    // Admin request succeeds and returns full un-capped ranking
    const adminRes = await app.request(
      '/api/admin/leaderboard/internal',
      { method: 'GET', headers: adminHeaders },
      env
    );
    assert.equal(adminRes.status, 200);
    const internalData = await adminRes.json();
    assert.equal(internalData.success, true);
    assert.ok(internalData.notice.includes('CONFIDENTIAL'));
    assert.ok(internalData.rankings.length >= 10);
  });

  test('9. Admin redemptions config (POST, PUT, PATCH) and stats routes', async () => {
    // 1. GET stats
    const statsRes = await app.request('/api/admin/redemptions/stats', { method: 'GET', headers: adminHeaders }, env);
    assert.equal(statsRes.status, 200);
    const statsData = await statsRes.json();
    assert.equal(statsData.success, true);
    assert.ok(statsData.stats !== undefined);

    // 2. GET config
    const configRes = await app.request('/api/admin/redemptions/config', { method: 'GET', headers: adminHeaders }, env);
    assert.equal(configRes.status, 200);
    const configData = await configRes.json();
    assert.equal(configData.success, true);
    assert.ok(Array.isArray(configData.items));

    // 3. POST config (used by AdminRedemptionsPanel)
    const postRes = await app.request(
      '/api/admin/redemptions/config',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          items: [
            {
              key: 'swag_kit',
              label: 'Welcome Swag & ID Kit',
              category: 'swag',
              maxAllowed: 1,
              stationName: 'Registration Desk',
              isActive: true,
            },
          ],
        }),
      },
      env
    );
    assert.equal(postRes.status, 200);
    const postData = await postRes.json();
    assert.equal(postData.success, true);

    // 4. PUT config
    const putRes = await app.request(
      '/api/admin/redemptions/config',
      {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          items: [
            {
              key: 'swag_kit',
              label: 'Welcome Swag & ID Kit',
              category: 'swag',
              maxAllowed: 1,
              stationName: 'Registration Desk',
              isActive: true,
            },
          ],
        }),
      },
      env
    );
    assert.equal(putRes.status, 200);
  });
});
