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
});
