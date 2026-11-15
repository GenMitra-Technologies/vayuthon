import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.ts';
import { mockStorage } from '../src/services/supabase.ts';
import { grantFixtureConsent, consentTestSalt } from './fixtures/dpdp.mjs';

const request = app.request.bind(app);
app.request = (...args) => { grantFixtureConsent(mockStorage); return request(...args); };

test('Registration Dropdown & Partner Isolation Suite', async (t) => {
  const env = {
    EDITION_SLUG: '2026',
    USE_MOCK_STORAGE: 'true',
    ENVIRONMENT: 'test',
    CONSENT_HASH_SALT: consentTestSalt,
    LEADERBOARD_DISABLED: 'false',
    ADMIN_API_TOKEN: 'super_secret_admin_token_2026_xyz',
  };

  // Seed mockStorage with a mix of partner and non-partner colleges
  const testColleges = [
    {
      id: 'col-partner-1',
      name: 'Official Partner University',
      normalized_name: 'official partner university',
      city: 'Guntur',
      state: 'Andhra Pradesh',
      status: 'approved',
      partner_status: 'partner',
      logo_consent: true,
      logo_url: 'https://example.com/logo1.png',
      student_strength: 4000,
      size_category: 'large',
    },
    {
      id: 'col-general-1',
      name: 'Chalapathi Institute of Technology (CIT)',
      normalized_name: 'chalapathi institute of technology cit',
      aliases: ['CIT', 'Chalapathi'],
      city: 'Guntur',
      state: 'Andhra Pradesh',
      status: 'approved',
      partner_status: 'interested', // NOT partner
      logo_consent: false,
      logo_url: null,
      student_strength: 3500,
      size_category: 'large',
    },
    {
      id: 'col-general-2',
      name: 'Indian Institute of Technology (IIT) Madras',
      normalized_name: 'indian institute of technology iit madras',
      aliases: ['IITM', 'IIT Madras'],
      city: 'Chennai',
      state: 'Tamil Nadu',
      status: 'approved',
      partner_status: 'interested', // NOT partner
      logo_consent: false,
      logo_url: null,
      student_strength: 11000,
      size_category: 'large',
    },
    {
      id: 'col-general-3',
      name: 'National Institute of Technology (NIT) Warangal',
      normalized_name: 'national institute of technology nit warangal',
      aliases: ['NITW', 'NIT Warangal'],
      city: 'Warangal',
      state: 'Telangana',
      status: 'approved',
      partner_status: 'interested', // NOT partner
      logo_consent: false,
      logo_url: null,
      student_strength: 6500,
      size_category: 'large',
    },
  ];

  // Backup and restore mockStorage
  const originalColleges = [...mockStorage.colleges];
  t.beforeEach(() => {
    mockStorage.colleges = [...testColleges];
  });
  t.after(() => {
    mockStorage.colleges = [...originalColleges];
  });

  await t.test('1. GET /api/colleges returns all approved colleges for registration dropdown with isPartner metadata', async () => {
    const res = await app.request('/api/colleges', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.colleges));
    assert.equal(data.colleges.length, 4);

    const cit = data.colleges.find((c) => c.name.includes('Chalapathi Institute of Technology'));
    assert.ok(cit);
    assert.equal(cit.isPartner, false, 'CIT must NOT be marked as partner');
    assert.equal(cit.partnerStatus, 'interested');

    const iitm = data.colleges.find((c) => c.id === 'col-general-2');
    assert.ok(iitm);
    assert.equal(iitm.name, 'Indian Institute of Technology (IIT) Madras');
    assert.equal(iitm.isPartner, false, 'IIT Madras must NOT be marked as partner');

    const partner = data.colleges.find((c) => c.id === 'col-partner-1');
    assert.ok(partner);
    assert.equal(partner.isPartner, true);
    assert.equal(partner.partnerStatus, 'partner');
  });

  await t.test('2. GET /api/colleges/search filters by query without altering partner status', async () => {
    const res = await app.request('/api/colleges/search?q=warangal', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.colleges.length, 1);
    assert.equal(data.colleges[0].name, 'National Institute of Technology (NIT) Warangal');
    assert.equal(data.colleges[0].isPartner, false);
    assert.equal(data.colleges[0].partnerStatus, 'interested');
  });

  await t.test('3. Partner Wall (/api/colleges/partner-wall) strictly excludes non-partner institutions', async () => {
    const res = await app.request('/api/colleges/partner-wall', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.colleges));

    // Only 'col-partner-1' must be returned
    assert.equal(data.colleges.length, 1);
    assert.equal(data.colleges[0].id, 'col-partner-1');
    assert.equal(data.colleges[0].name, 'Official Partner University');

    // CIT, IIT Madras, NIT Warangal must NEVER appear in partner-wall
    const hasCit = data.colleges.some((c) => c.name.includes('Chalapathi Institute of Technology'));
    const hasIitm = data.colleges.some((c) => c.name.includes('IIT Madras'));
    const hasNitw = data.colleges.some((c) => c.name.includes('NIT Warangal'));
    assert.equal(hasCit, false, 'CIT must not be in partner-wall');
    assert.equal(hasIitm, false, 'IIT Madras must not be in partner-wall');
    assert.equal(hasNitw, false, 'NIT Warangal must not be in partner-wall');
  });

  await t.test('4. Leaderboard partnerWall strictly excludes non-partner institutions', async () => {
    const res = await app.request('/api/leaderboard?scope=overall', { method: 'GET' }, env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.partnerWall));

    assert.equal(data.partnerWall.length, 1);
    assert.equal(data.partnerWall[0].id, 'col-partner-1');

    const leak = data.partnerWall.some((p) => p.name.includes('Chalapathi Institute of Technology') || p.name.includes('IIT Madras'));
    assert.equal(leak, false, 'Seeded general institutions must never leak into leaderboard partnerWall');
  });

  await t.test('5. Unlisted custom college entered during squad registration creates a pending college record for admin review', async () => {
    const db = new (await import('../src/services/supabase.ts')).DatabaseService(env);
    await db.updateConfig('2026', {
      status: 'REGISTRATION_OPEN',
      public_checkout_enabled: true,
      enabled_payment_gateways: ['razorpay', 'cashfree'],
      registration_close_at: '2027-12-31T23:59:59Z',
    });
    const customCollegeName = 'New Pioneer Institute of Technology';
    const regPayload = {
      editionSlug: '2026',
      teamName: 'Custom College Squad',
      problemStatementTitle: 'Decentralized Solar Grid Monitoring',
      solutionMedium: 'hardware',
      captainConsent: true,
      plan: 'team_pass',
      participants: [
        {
          name: 'Captain Alex',
          email: 'captain.alex@example.test',
          phone: '9876543210',
          isCaptain: true,
          participantStatus: 'student',
          college: customCollegeName,
          // collegeId deliberately omitted / undefined to simulate custom unlisted entry
          degree: 'B.Tech CSE',
          graduationYear: 2026,
        },
      ],
      consents: {
        event_processing: true,
        event_media: true,
        age_18_declaration: true,
      },
    };

    const regRes = await app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    }, env);

    const regData = await regRes.json();
    if (regRes.status !== 201) console.log('regData error:', regData);
    assert.equal(regRes.status, 201);
    assert.equal(regData.success, true);

    // Verify pending college was created in DatabaseService
    const createdCollege = mockStorage.colleges.find((c) => c.name === customCollegeName);
    assert.ok(createdCollege, 'Custom college should have been created in colleges table');
    assert.equal(createdCollege.status, 'pending');
    assert.equal(createdCollege.partner_status, 'interested');

    // Verify participant was linked to this new pending college
    const createdParticipant = mockStorage.participants.find((p) => p.email === 'captain.alex@example.test');
    assert.ok(createdParticipant);
    assert.equal(createdParticipant.college_id, createdCollege.id);

    // Verify admin can see it under colleges endpoint with status=pending
    const adminCollegesRes = await app.request('/api/admin/colleges?status=pending', {
      method: 'GET',
      headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` },
    }, env);
    assert.equal(adminCollegesRes.status, 200);
    const adminData = await adminCollegesRes.json();
    assert.ok(adminData.success);
    const foundInAdmin = adminData.colleges.find((c) => c.name === customCollegeName);
    assert.ok(foundInAdmin, 'Admin must see the newly requested custom college under pending colleges');
    assert.equal(foundInAdmin.status, 'pending');
  });
});
