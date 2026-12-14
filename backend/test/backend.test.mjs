import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import app from '../src/index.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { CashfreeProvider } from '../src/services/providers/cashfree.ts';
import { RazorpayProvider } from '../src/services/providers/razorpay.ts';
import {
  parseToTimestamptz,
  formatDateTimeIST,
  formatCalendarDate,
  formatStartEndTimeDisplay,
  APP_TIMEZONE,
  IST_OFFSET_STRING,
} from '../src/utils/timezone.ts';

const mockEnv = {
  EDITION_SLUG: '2026',
  ENVIRONMENT: 'test', CONSENT_HASH_SALT: consentTestSalt,
  USE_MOCK_STORAGE: 'true',
  ADMIN_API_TOKEN: 'super_secret_admin_token_2026_xyz',
  RAZORPAY_KEY_ID: 'rzp_test_sample',
  RAZORPAY_KEY_SECRET: 'test_secret_key_123',
  RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_456',
  CASHFREE_APP_ID: 'TEST_cf_app_id',
  CASHFREE_SECRET_KEY: 'test_cashfree_secret_key_789',
  PUBLIC_SITE_URL: 'https://vayuthon.genmitra.com',
};

function generateRazorpayWebhookSig(secret, rawBody) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

function generateRazorpayCheckoutSig(secret, orderId, paymentId) {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function generateCashfreeWebhookSig(secret, timestamp, rawBody) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}${rawBody}`).digest('base64');
}

// Intercept external gateway order calls in unit test suite to avoid network/unauthorized errors with test keys
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (url.includes('api.razorpay.com/v1/orders')) {
    return new Response(
      JSON.stringify({
        id: `order_synth_rzp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        amount: 99900,
        currency: 'INR',
        status: 'created',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }
  return originalFetch(input, init);
};

// ----------------------------------------------------------------------------
// 1. Health & Configuration Tests
// ----------------------------------------------------------------------------
test('GET /api/health returns 200 and healthy status', async () => {
  const res = await app.request('/api/health', {}, mockEnv);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'healthy');
  assert.equal(data.edition, '2026');
});

test('GET /api/config returns official event config and 10 inspiration areas', async () => {
  const res = await app.request('/api/config', {}, mockEnv);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.config.title, 'VAYUTHON 2026');
  assert.equal(data.config.status, 'REGISTRATION_CLOSED');
  assert.equal(data.config.currentPhase, 'REGISTRATION_CLOSED');
  assert.equal(data.config.timezone, 'Asia/Kolkata');
  assert.equal(data.config.eventDate, '2026-12-19');
  assert.equal(data.config.eventDateDisplay, '19 December 2026');
  assert.equal(data.config.durationHours, 24);
  assert.equal(data.config.timeStatus, 'tba');
  assert.equal(data.config.startAt, null);
  assert.equal(data.config.endAt, null);
  assert.equal(data.config.startEndTimeDisplay, 'To be announced');
  assert.equal(data.config.registrationOpenAt, null);
  assert.equal(data.config.registrationOpenAtDisplay, null);
  assert.equal(data.config.registrationCloseAt, null);
  assert.equal(data.config.registrationCloseAtDisplay, null);
  assert.equal(data.config.submissionDeadline, null);
  assert.equal(data.config.submissionDeadlineDisplay, null);
  assert.equal(data.config.registrationFee, 499);
  assert.equal(data.config.feeUnit, 'per_team');
  assert.equal(data.config.currency, 'INR');
  assert.equal(data.config.minTeamSize, 1);
  assert.equal(data.config.maxTeamSize, 5);
  assert.equal(data.inspirationAreas.length, 10);
  assert.equal(data.inspirationAreas[0].name, 'Agriculture & Rural Development');
  assert.equal(data.inspirationAreas[9].name, 'Self Innovation (Wildcard)');
});

// ----------------------------------------------------------------------------
// 1.1 Timezone & IST Formatting Unit Tests
// ----------------------------------------------------------------------------
test('Timezone utility formatCalendarDate formats YYYY-MM-DD to Indian locale', () => {
  assert.equal(formatCalendarDate('2026-12-19'), '19 December 2026');
  assert.equal(formatCalendarDate(null), 'To be announced');
  assert.equal(formatCalendarDate(''), 'To be announced');
  assert.equal(formatCalendarDate('invalid-date'), 'invalid-date');
});

test('Timezone utility parseToTimestamptz correctly parses explicit offsets and anchors to IST', () => {
  // Explicit UTC instant
  const utcInput = '2026-12-19T03:30:00Z';
  assert.equal(parseToTimestamptz(utcInput), '2026-12-19T03:30:00.000Z');

  // Explicit IST instant (+05:30)
  const istInput = '2026-12-19T09:00:00+05:30';
  assert.equal(parseToTimestamptz(istInput), '2026-12-19T03:30:00.000Z');

  // Space-delimited ISO format with timezone offset
  const spaceInput = '2026-12-19 09:00:00+05:30';
  assert.equal(parseToTimestamptz(spaceInput), '2026-12-19T03:30:00.000Z');

  // String without explicit offset is anchored to Asia/Kolkata (+05:30)
  const naiveInput = '2026-12-19T09:00:00';
  assert.equal(parseToTimestamptz(naiveInput), '2026-12-19T03:30:00.000Z');

  // Null or empty returns null
  assert.equal(parseToTimestamptz(null), null);
  assert.equal(parseToTimestamptz(''), null);

  // Invalid date string throws descriptive error
  assert.throws(() => parseToTimestamptz('not-a-timestamp'), /Invalid timestamp format/);
});

test('Timezone utility formatDateTimeIST renders correct 12-hour IST representation', () => {
  // 03:30 UTC = 09:00 AM IST
  const utcInstant = '2026-12-19T03:30:00.000Z';
  const istFormatted = formatDateTimeIST(utcInstant);
  assert.ok(istFormatted.includes('19 Dec 2026'), `Expected 19 Dec 2026, got ${istFormatted}`);
  assert.ok(istFormatted.toLowerCase().includes('9:00 am') || istFormatted.toLowerCase().includes('09:00 am'), `Expected 9:00 am, got ${istFormatted}`);
  assert.ok(istFormatted.endsWith('IST'), `Expected string to end with IST, got ${istFormatted}`);

  // Null input returns null
  assert.equal(formatDateTimeIST(null), null);
});

test('Timezone utility formatStartEndTimeDisplay preserves TBA when unconfirmed or missing instants', () => {
  // Status 'tba' with nulls
  assert.equal(formatStartEndTimeDisplay(null, null, 'tba'), 'To be announced');

  // Status 'confirmed' but missing one instant
  assert.equal(formatStartEndTimeDisplay('2026-12-19T03:30:00.000Z', null, 'confirmed'), 'To be announced');

  // Status 'confirmed' with both instants
  const display = formatStartEndTimeDisplay('2026-12-19T03:30:00.000Z', '2026-12-20T03:30:00.000Z', 'confirmed');
  assert.ok(display.includes('19 Dec 2026') && display.includes('20 Dec 2026') && display.includes('IST'));
});

test('PATCH /api/admin/config normalizes timezone-aware timestamps and updates config', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  // 1. Update with confirmed event start/end in IST
  const patchRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'confirmed',
        start_at: '2026-12-19T09:00:00+05:30',
        end_at: '2026-12-20T09:00:00+05:30',
      }),
    },
    mockEnv
  );
  assert.equal(patchRes.status, 200);
  const patchData = await patchRes.json();
  assert.equal(patchData.success, true);
  assert.equal(patchData.config.time_status, 'confirmed');
  // Stored internally as UTC instant:
  assert.equal(patchData.config.start_at, '2026-12-19T03:30:00.000Z');
  assert.equal(patchData.config.end_at, '2026-12-20T03:30:00.000Z');

  // 2. GET /api/config reflects confirmed IST start/end display
  const cfgRes = await app.request('/api/config', {}, mockEnv);
  assert.equal(cfgRes.status, 200);
  const cfgData = await cfgRes.json();
  assert.equal(cfgData.config.timeStatus, 'confirmed');
  assert.ok(cfgData.config.startEndTimeDisplay.includes('19 Dec 2026') && cfgData.config.startEndTimeDisplay.includes('IST'));

  // 3. Reject invalid timestamp format with 400
  const invalidRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        start_at: 'not-a-valid-date-time',
      }),
    },
    mockEnv
  );
  assert.equal(invalidRes.status, 400);

  // 3a. Invariant: TBA requires NULL start/end timestamps
  const tbaWithTimestampRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'tba',
        start_at: '2026-12-19T09:00:00+05:30',
      }),
    },
    mockEnv
  );
  assert.equal(tbaWithTimestampRes.status, 400);

  // 3b. Invariant: Confirmed time requires both start_at and end_at
  const missingEndRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'confirmed',
        start_at: '2026-12-19T09:00:00+05:30',
        end_at: null,
      }),
    },
    mockEnv
  );
  assert.equal(missingEndRes.status, 400);

  // 3c. Invariant: End timestamp must follow start timestamp
  const reversedTimeRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'confirmed',
        start_at: '2026-12-20T09:00:00+05:30',
        end_at: '2026-12-19T09:00:00+05:30',
      }),
    },
    mockEnv
  );
  assert.equal(reversedTimeRes.status, 400);

  // 3d. Invariant: The interval must match duration_hours (12h vs 24h)
  const durationMismatchRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'confirmed',
        start_at: '2026-12-19T09:00:00+05:30',
        end_at: '2026-12-19T21:00:00+05:30', // 12 hours
      }),
    },
    mockEnv
  );
  assert.equal(durationMismatchRes.status, 400);

  // 3e. Invariant: Date-only values are never shifted by timezone conversion (strict YYYY-MM-DD)
  const invalidDateRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        event_date: '19/12/2026',
      }),
    },
    mockEnv
  );
  assert.equal(invalidDateRes.status, 400);

  // 3f. Registration window is stored as IST-normalized instants and cannot close before it opens.
  const registrationWindowRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        registration_open_at: '2026-11-01T10:00:00',
        registration_close_at: '2026-11-30T18:00:00',
      }),
    },
    mockEnv
  );
  assert.equal(registrationWindowRes.status, 200);
  const registrationWindowData = await registrationWindowRes.json();
  assert.equal(registrationWindowData.config.registration_open_at, '2026-11-01T04:30:00.000Z');
  assert.equal(registrationWindowData.config.registration_close_at, '2026-11-30T12:30:00.000Z');

  const reversedRegistrationWindowRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        registration_open_at: '2026-12-01T10:00:00',
        registration_close_at: '2026-11-30T18:00:00',
      }),
    },
    mockEnv
  );
  assert.equal(reversedRegistrationWindowRes.status, 400);

  // 4. Restore back to clean initial TBA state
  const revertRes = await app.request(
    '/api/admin/config',
    {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        time_status: 'tba',
        start_at: null,
        end_at: null,
        registration_open_at: null,
        registration_close_at: null,
      }),
    },
    mockEnv
  );
  assert.equal(revertRes.status, 200);
  const revertedCfg = await revertRes.json();
  assert.equal(revertedCfg.config.time_status, 'tba');
  assert.equal(revertedCfg.config.start_at, null);
  assert.equal(revertedCfg.config.end_at, null);
});

test('PATCH /api/admin/config controls whether partnership categories accompany active sponsors', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  const enableRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ show_partnership_categories_with_sponsors: true }),
  }, mockEnv);
  assert.equal(enableRes.status, 200);
  assert.equal((await enableRes.json()).config.show_partnership_categories_with_sponsors, true);

  const invalidRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ show_partnership_categories_with_sponsors: 'yes' }),
  }, mockEnv);
  assert.equal(invalidRes.status, 400);

  const resetRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ show_partnership_categories_with_sponsors: false }),
  }, mockEnv);
  assert.equal(resetRes.status, 200);
});

test('PATCH /api/admin/config allows admin to configure YouTube live stream URL, status, and metadata', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  // 1. Invalid status rejection
  const invalidStatusRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ live_stream_status: 'broadcasting_somewhere' }),
  }, mockEnv);
  assert.equal(invalidStatusRes.status, 400);

  for (const url of ['javascript:alert(1)', 'https://youtube.com.example.test/watch?v=dQw4w9WgXcQ']) {
    const invalidUrl = await app.request('/api/admin/config', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ live_stream_url: url }),
    }, mockEnv);
    assert.equal(invalidUrl.status, 400);
  }

  // 2. Successful update with YouTube URL and status
  const updateRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      live_stream_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      live_stream_title: 'VAYUTHON 2026: Official Grand Finale Stream',
      live_stream_status: 'live',
      live_stream_description: 'Broadcasting live from Auditorium Hall A',
    }),
  }, mockEnv);
  assert.equal(updateRes.status, 200);
  const updatedBody = await updateRes.json();
  assert.equal(updatedBody.config.live_stream_url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(updatedBody.config.live_stream_status, 'live');
  assert.equal(updatedBody.config.live_stream_title, 'VAYUTHON 2026: Official Grand Finale Stream');

  // 3. GET /api/config returns live stream fields
  const getRes = await app.request('/api/config', {}, mockEnv);
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.config.liveStreamUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(getBody.config.liveStreamStatus, 'live');
  assert.equal(getBody.config.liveStreamTitle, 'VAYUTHON 2026: Official Grand Finale Stream');

  // 4. Reset to standby / clean state
  const resetRes = await app.request('/api/admin/config', {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      live_stream_url: '',
      live_stream_status: 'standby',
      live_stream_title: 'VAYUTHON 2026 Grand Finale & Main Dais Live Stream',
    }),
  }, mockEnv);
  assert.equal(resetRes.status, 200);
});

// ----------------------------------------------------------------------------
// 2. Admin Authentication Tests
// ----------------------------------------------------------------------------
test('Admin Auth fails closed (500) if ADMIN_API_TOKEN is absent, too short (< 32 chars), or placeholder', async () => {
  const resMissing = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: 'Bearer short' } },
    { ...mockEnv, ADMIN_API_TOKEN: '' }
  );
  assert.equal(resMissing.status, 500);

  // 31 characters (< 32 required)
  const res31Chars = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: 'Bearer short' } },
    { ...mockEnv, ADMIN_API_TOKEN: '1234567890123456789012345678901' }
  );
  assert.equal(res31Chars.status, 500);

  // Placeholder token rejected even if long
  const resPlaceholder = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: 'Bearer short' } },
    { ...mockEnv, ADMIN_API_TOKEN: 'changeme_placeholder_token_for_vayuthon_2026' }
  );
  assert.equal(resPlaceholder.status, 500);
});

test('Admin Auth rejects request with missing or malformed Authorization header (401)', async () => {
  const resNone = await app.request('/api/admin/registrations', {}, mockEnv);
  assert.equal(resNone.status, 401);

  const resBasic = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: 'Basic user:pass' } },
    mockEnv
  );
  assert.equal(resBasic.status, 401);
});

test('Admin Auth rejects invalid bearer token with timing-safe check (403)', async () => {
  const resWrong = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: 'Bearer wrong_token_attempt_123456789' } },
    mockEnv
  );
  assert.equal(resWrong.status, 403);
});

test('Admin Auth accepts valid bearer token and authorizes CSV export', async () => {
  const resAuth = await app.request(
    '/api/admin/registrations',
    { headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` } },
    mockEnv
  );
  assert.equal(resAuth.status, 200);

  const resCsv = await app.request(
    '/api/admin/export/csv',
    { headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` } },
    mockEnv
  );
  assert.equal(resCsv.status, 200);
  assert.ok(resCsv.headers.get('content-type')?.includes('text/csv'));
  const text = await resCsv.text();
  assert.ok(text.includes('Team Name,Solution Medium'));
});

test('GET /api/admin/export/sponsor-talent/csv respects DPDP consent and exports only opted-in talent', async () => {
  // 1. Unauthenticated request must fail
  const unauthRes = await app.request('/api/admin/export/sponsor-talent/csv', {}, mockEnv);
  assert.equal(unauthRes.status, 401);

  // 2. Register User A with sponsor opt-in = true
  const regUserARes = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'optin.builder@domain.org',
        password: 'Password123!',
        fullName: 'Consenting Builder',
        phone: '9876543210',
        consents: { ...requiredConsents, career_opportunities: true },
        linkedinUrl: 'https://linkedin.com/in/consenting-builder',
        githubUrl: 'https://github.com/consenting-builder',
      }),
    },
    mockEnv
  );
  assert.equal(regUserARes.status, 201);

  // 3. Register User B with sponsor opt-in = false (refused consent)
  const regUserBRes = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'private.builder@domain.org',
        password: 'Password123!',
        fullName: 'Private Builder', phone: '9876543210', consents: requiredConsents,
        shareWithSponsors: false,
      }),
    },
    mockEnv
  );
  assert.equal(regUserBRes.status, 201);

  const { mockStorage } = await import('../src/services/supabase.ts');
  mockStorage.participants.push({ id: crypto.randomUUID(), edition_slug: '2026', name: 'Consenting Builder', confirmation_status: 'confirmed', email: 'optin.builder@domain.org', phone: '9876543210', college: 'Test College', degree: 'BTech', graduation_year: 2026 });
  // 4. Admin exports sponsor talent book
  const resTalentCsv = await app.request(
    '/api/admin/export/sponsor-talent/csv',
    { headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` } },
    mockEnv
  );
  assert.equal(resTalentCsv.status, 200);
  assert.ok(resTalentCsv.headers.get('content-type')?.includes('text/csv'));
  const talentCsvText = await resTalentCsv.text();

  // 5. Must include Consenting Builder and DPDP status, and strictly EXCLUDE Private Builder
  assert.ok(talentCsvText.includes('Consenting Builder'));
  assert.ok(talentCsvText.includes('optin.builder@domain.org'));
  assert.ok(talentCsvText.includes('https://linkedin.com/in/consenting-builder'));
  assert.ok(talentCsvText.includes('career_opportunities'));
  assert.ok(!talentCsvText.includes('private.builder@domain.org'));
  assert.ok(!talentCsvText.includes('Private Builder'));
});

// ----------------------------------------------------------------------------
// 3. Registration Validation & Closed State Tests
// ----------------------------------------------------------------------------
test('POST /api/registrations rejects invalid payload without captain', async () => {
  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'Innovators No Captain',
        plan: 'team_pass',
        problemStatementTitle: 'Drone based irrigation',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'John Doe',
            email: 'john@example.com',
            phone: '9876543210',
            college: 'Test College',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: false,
          },
        ],
      }),
    },
    mockEnv
  );
  assert.equal(res.status, 400);
});

test('POST /api/registrations rejects duplicate emails within same squad', async () => {
  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'Duplicate Members Squad',
        plan: 'team_pass',
        problemStatementTitle: 'Smart mesh network for rescue',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'Alice',
            email: 'same@example.com',
            phone: '9876543210',
            college: 'Uni',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: true,
          },
          {
            name: 'Bob',
            email: 'same@example.com',
            phone: '9876543211',
            college: 'Uni',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: false,
          },
        ],
      }),
    },
    mockEnv
  );
  assert.equal(res.status, 400);
});

test('POST /api/registrations rejects registration when status is REGISTRATION_CLOSED', async () => {
  // Confirm rejection when registration status is closed (the default state)
  const db = new DatabaseService(mockEnv);
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED' });

  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'Late Squad',
        plan: 'team_pass',
        problemStatementTitle: 'Edge computing mesh network',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'Late Captain',
            email: 'late@example.com',
            phone: '9876543210',
            college: 'College',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: true,
          },
        ],
      }),
    },
    mockEnv
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.ok(data.error.includes('closed'));
});

test('POST /api/registrations rejects checkout with 403 when public checkout is disabled by event administration', async () => {
  const db = new DatabaseService(mockEnv);
  await db.updateConfig('2026', { status: 'REGISTRATION_OPEN', public_checkout_enabled: false, registration_close_at: '2027-12-31T23:59:59Z' });

  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'Attempted Paid Squad',
        plan: 'team_pass',
        problemStatementTitle: 'Smart drone sensor network',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'Payer One',
            email: 'payer1@example.com',
            phone: '9876543210',
            college: 'University',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: true,
          },
        ],
      }),
    },
    mockEnv
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.ok(data.error.includes('Portal checkout is not enabled'));

  // Reset to REGISTRATION_CLOSED
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED' });
});

test('POST /api/registrations rejects a gateway disabled by event administration', async () => {
  const db = new DatabaseService(mockEnv);
  await db.updateConfig('2026', {
    status: 'REGISTRATION_OPEN',
    public_checkout_enabled: true,
    enabled_payment_gateways: ['cashfree'],
    registration_close_at: '2027-12-31T23:59:59Z',
  });

  const res = await app.request('/api/registrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      editionSlug: '2026',
      teamName: 'Blocked Gateway Squad',
      plan: 'team_pass',
      problemStatementTitle: 'Energy-efficient campus grid monitoring',
      captainConsent: true, consents: requiredConsents,
      preferredProvider: 'razorpay',
      participants: [{ name: 'Gateway Tester', email: 'gateway.tester@example.com', phone: '9876543210', college: 'University', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
    }),
  }, mockEnv);

  assert.equal(res.status, 403);
  assert.ok((await res.json()).error.includes('not enabled by event administration'));
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED', public_checkout_enabled: false, enabled_payment_gateways: ['razorpay', 'cashfree'] });
});

test('POST /api/registrations creates team atomically when public checkout is enabled by event administration', async () => {
  const paidEnv = mockEnv;
  const db = new DatabaseService(paidEnv);
  await db.updateConfig('2026', { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, enabled_payment_gateways: ['razorpay', 'cashfree'], registration_close_at: '2027-12-31T23:59:59Z' });

  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'AeroBuilders Beta',
        plan: 'team_pass',
        problemStatementTitle: 'Autonomous high-voltage line inspection drone with edge vision',
        solutionMedium: 'hybrid',
        captainConsent: true, consents: requiredConsents,
        preferredProvider: 'razorpay',
        participants: [
          {
            name: 'Vikram Rao',
            email: 'vikram.unique@chalapathi.edu',
            phone: '9876543210',
            college: 'Chalapathi University',
            degree: 'B.Tech Robotics',
            graduationYear: 2026,
            isCaptain: true,
          },
        ],
      }),
    },
    paidEnv
  );
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.teamId);
  assert.equal(data.status, 'pending_payment');
  assert.equal(data.payment.required, true);
  assert.equal(data.payment.fee, 499);
  assert.equal(data.payment.feeUnit, 'per_team');
  assert.equal(data.payment.currency, 'INR');
  assert.equal(data.payment.amountSubunits, 49900);
  assert.equal(data.payment.deferred, true);
  assert.equal(data.payment.orderId, undefined);
  assert.equal(data.payment.checkoutKeyId, undefined);
  assert.equal(mockStorage.payments.some(row => row.team_id === data.teamId), false);
});

test('POST /api/registrations rejects duplicate team name and duplicate participant email across submissions', async () => {
  const paidEnv = mockEnv;

  // Duplicate team name
  const resDupTeam = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'AeroBuilders Beta', // Already registered above!
        plan: 'team_pass',
        problemStatementTitle: 'Alternative problem statement',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'Different Person',
            email: 'diff@example.com',
            phone: '9876543210',
            college: 'Chalapathi University',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: true,
          },
        ],
      }),
    },
    paidEnv
  );
  assert.equal(resDupTeam.status, 409);
  assert.deepEqual(await resDupTeam.json(), {
    success: false,
    error: 'Registration failed',
    code: 'SQUAD_NAME_TAKEN',
    message: 'This squad name is already taken. Choose a different name.',
  });

  // Duplicate participant email
  const resDupEmail = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        teamName: 'Brand New Team Name',
        plan: 'team_pass',
        problemStatementTitle: 'Alternative problem statement',
        captainConsent: true, consents: requiredConsents,
        participants: [
          {
            name: 'Same Person Again',
            email: 'vikram.unique@chalapathi.edu', // Already registered!
            phone: '9876543210',
            college: 'Chalapathi University',
            degree: 'B.Tech',
            graduationYear: 2026,
            isCaptain: true,
          },
        ],
      }),
    },
    paidEnv
  );
  assert.equal(resDupEmail.status, 400);
});

test('Payment-order creation charges ₹499 exactly once per team (49900 paise) without multiplying by member count', async () => {
  const paidEnv = mockEnv;

  // Register a 4-builder squad
  const payload = {
    editionSlug: '2026',
    teamName: 'MultiBuilder Squad',
    plan: 'team_pass',
    problemStatementTitle: 'Decentralized Microgrid Controller',
    solutionMedium: 'hybrid',
    captainConsent: true, consents: requiredConsents,
    preferredProvider: 'razorpay',
    participants: [
      { name: 'Leader Alice', email: 'alice@mb.edu', phone: '9876543210', college: 'CU', degree: 'BTech', graduationYear: 2026, isCaptain: true },
      { name: 'Member Bob', email: 'bob@mb.edu', phone: '9876543211', college: 'CU', degree: 'BTech', graduationYear: 2026, isCaptain: false },
      { name: 'Member Charlie', email: 'charlie@mb.edu', phone: '9876543212', college: 'CU', degree: 'BTech', graduationYear: 2026, isCaptain: false },
      { name: 'Member Dave', email: 'dave@mb.edu', phone: '9876543213', college: 'CU', degree: 'BTech', graduationYear: 2026, isCaptain: false },
    ],
  };

  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    paidEnv
  );
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.payment.fee, 499, 'Fee must be exactly ₹499 for the entire team');
  assert.equal(data.payment.feeUnit, 'per_team', 'Fee unit must be per_team');
  assert.equal(data.payment.currency, 'INR', 'Currency must be INR');
  assert.equal(data.payment.amountSubunits, 49900, 'Minor units must be exactly 49900 paise');
  assert.notEqual(data.payment.amountSubunits, 49900 * 4, 'Must NOT multiply fee by member count');

  // Also verify Cashfree provider charges 49900 paise exactly once per team
  payload.teamName = 'MultiBuilder Cashfree Squad';
  payload.preferredProvider = 'cashfree';
  payload.participants[0].email = 'cf.alice@mb.edu';
  payload.participants[1].email = 'cf.bob@mb.edu';
  payload.participants[2].email = 'cf.charlie@mb.edu';
  payload.participants[3].email = 'cf.dave@mb.edu';

  const resCf = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    paidEnv
  );
  assert.equal(resCf.status, 201);
  const dataCf = await resCf.json();
  assert.equal(dataCf.payment.fee, 499);
  assert.equal(dataCf.payment.amountSubunits, 49900);
  assert.equal(dataCf.payment.currency, 'INR');

  // Reset status to REGISTRATION_CLOSED as per requirements
  const db = new DatabaseService(paidEnv);
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED', public_checkout_enabled: false });
});

// ----------------------------------------------------------------------------
// 4. Payment Signature & Webhook Integrity Tests
// ----------------------------------------------------------------------------
test('POST /api/payments/verify rejects missing orderId or signature (400)', async () => {
  const res = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'razorpay' }),
    },
    mockEnv
  );
  assert.equal(res.status, 400);
});

test('POST /api/payments/verify validates Razorpay signature correctly and fails tampered signature', async () => {
  const orderId = 'order_test_999';
  const paymentId = 'pay_test_888';
  const validSignature = crypto
    .createHmac('sha256', mockEnv.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  // Register a mock pending payment in DB
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'PayVerify Team',
    plan: 'team_pass',
    problemStatement: 'Solar smart inverter',
    solutionMedium: 'hardware',
    captainName: 'Pay Capt',
    captainEmail: 'paycapt@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'P', email: 'paycapt@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Tampered signature
  const resTampered = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'razorpay',
        orderId,
        paymentId,
        signature: 'fake_tampered_signature_hex_123',
      }),
    },
    mockEnv
  );
  assert.equal(resTampered.status, 400);

  // Valid signature
  const resValid = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'razorpay',
        orderId,
        paymentId,
        signature: validSignature,
      }),
    },
    mockEnv
  );
  assert.equal(resValid.status, 200);
  const data = await resValid.json();
  assert.equal(data.success, true);
  assert.equal(data.status, 'confirmed');

  // Idempotency: second verify call returns duplicate: true
  const resDuplicate = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'razorpay',
        orderId,
        paymentId,
        signature: validSignature,
      }),
    },
    mockEnv
  );
  assert.equal(resDuplicate.status, 200);
  const dupData = await resDuplicate.json();
  assert.equal(dupData.duplicate, true);
});

test('POST /api/payments/webhook/razorpay rejects invalid signature and accepts valid signature', async () => {
  const orderId = 'order_rzp_webhook_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Webhook Team',
    plan: 'team_pass',
    problemStatement: 'Smart water quality buoy',
    solutionMedium: 'hardware',
    captainName: 'WH Capt',
    captainEmail: 'whcapt@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'WH', email: 'whcapt@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  const webhookPayload = JSON.stringify({
    event: 'order.paid',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_12345',
          order_id: orderId,
          amount: 99900, // 99900 paise = 999.00 INR
          currency: 'INR',
          status: 'captured',
        },
      },
    },
  });

  // Invalid signature
  const resInvalid = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'invalid_signature_hex',
      },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(resInvalid.status, 401);

  // Valid signature
  const validSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, webhookPayload);
  const resValid = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
      },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(resValid.status, 200);
  const data = await resValid.json();
  assert.equal(data.success, true);
  assert.equal(data.processed, true);

  // Regression Test: Mixed-case / uppercase header X-Razorpay-Signature
  const resUpper = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': validSig,
      },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(resUpper.status, 200);

  // Regression Test: Payload body tampered after signing fails closed with 401
  const tamperedPayload = webhookPayload.replace('order.paid', 'order.tampered');
  const resTampered = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
      },
      body: tamperedPayload,
    },
    mockEnv
  );
  assert.equal(resTampered.status, 401);
  const tamperedJson = await resTampered.json();
  assert.equal(tamperedJson.error, 'Invalid or unverified webhook signature');

  // Regression Test: Signature generated with outdated or rotated secret fails with 401
  const staleSig = generateRazorpayWebhookSig('outdated_stale_secret_prior_rotation', webhookPayload);
  const resStale = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': staleSig,
      },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(resStale.status, 401);
});

test('POST /api/payments/webhook/razorpay rejects underpayment amount mismatch', async () => {
  const orderId = 'order_rzp_underpay';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Underpay Team',
    plan: 'team_pass',
    problemStatement: 'Smart buoy',
    solutionMedium: 'hardware',
    captainName: 'Underpay Capt',
    captainEmail: 'underpay@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'UP', email: 'underpay@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Attacker tries to send 100 paise (₹1) instead of 99900 paise (₹999)
  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_underpay',
          order_id: orderId,
          amount: 100, // Only 1 INR!
          currency: 'INR',
        },
      },
    },
  });

  const validSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, webhookPayload);
  const res = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
      },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.ok(data.error.includes('Amount mismatch'));
});

test('POST /api/payments/webhook/cashfree validates timestamp replay and signature', async () => {
  const orderId = 'order_cf_wh_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Webhook Team',
    plan: 'team_pass',
    problemStatement: 'Smart buoy',
    solutionMedium: 'hardware',
    captainName: 'CF Capt',
    captainEmail: 'cfcapt@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'CF', email: 'cfcapt@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'cashfree',
  });

  const payload = JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: {
        order_id: orderId,
        order_amount: 999.00,
        order_currency: 'INR',
      },
      payment: {
        cf_payment_id: 12345678,
      },
    },
  });

  // Replay attack: timestamp is 1 hour old (3600 seconds ago)
  const oldTimestamp = (Math.floor(Date.now() / 1000) - 3600).toString();
  const oldSig = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, oldTimestamp, payload);
  const resOld = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': oldTimestamp,
        'x-webhook-signature': oldSig,
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resOld.status, 401);

  // Future spoofing attack: timestamp is 1 hour in future (3600 seconds ahead)
  const futureTimestamp = (Math.floor(Date.now() / 1000) + 3600).toString();
  const futureSig = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, futureTimestamp, payload);
  const resFuture = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': futureTimestamp,
        'x-webhook-signature': futureSig,
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resFuture.status, 401);

  // Malformed timestamp string
  const resMalformed = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': 'not-a-timestamp',
        'x-webhook-signature': 'sig',
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resMalformed.status, 401);

  // Fresh timestamp (< 5 minutes old)
  const freshTimestamp = Math.floor(Date.now() / 1000).toString();
  const freshSig = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, freshTimestamp, payload);
  const resFresh = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': freshTimestamp,
        'x-webhook-signature': freshSig,
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resFresh.status, 200);
  const data = await resFresh.json();
  assert.equal(data.success, true);
  assert.equal(data.duplicate, false);
  assert.equal(data.attemptStatus, 'captured');
  assert.equal(data.paymentStatus, 'success');
  assert.equal(data.status, 'success');

  // Millisecond timestamp (13 digits as delivered by Cashfree)
  const msTimestamp = Date.now().toString();
  const msSig = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, msTimestamp, payload);
  const resMs = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': msTimestamp,
        'x-webhook-signature': msSig,
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resMs.status, 200);
  const dataMs = await resMs.json();
  assert.equal(dataMs.success, true);
  assert.equal(dataMs.duplicate, true);

  // Duplicate webhook delivery for Cashfree is idempotent
  const resDup = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': freshTimestamp,
        'x-webhook-signature': freshSig,
      },
      body: payload,
    },
    mockEnv
  );
  assert.equal(resDup.status, 200);
  const dataDup = await resDup.json();
  assert.equal(dataDup.duplicate, true);
  assert.equal(dataDup.attemptStatus, 'captured');
  assert.equal(dataDup.paymentStatus, 'success');
  assert.equal(dataDup.status, 'success');
});

test('POST /api/payments/verify supports Cashfree checkout server verification and enforces INR/PAID', async () => {
  const orderId = 'order_cf_verify_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Checkout Squad',
    plan: 'team_pass',
    problemStatement: 'Solar water purification',
    solutionMedium: 'hardware',
    captainName: 'CF Verify Capt',
    captainEmail: 'cfverify@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'CF V', email: 'cfverify@example.com', is_captain: true }],
    fee: 499.00,
    orderId,
    provider: 'cashfree',
  });

  const res = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'cashfree',
        orderId,
      }),
    },
    mockEnv
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.status, 'confirmed');

  // Verify status endpoint
  const statusRes = await app.request(`/api/payments/status/${orderId}`, {}, mockEnv);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(statusData.verified, true);
  assert.equal(statusData.status, 'success');

  // Server verification rejects non-existent order with 404
  const resNonExistent = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'cashfree',
        orderId: 'non_existent_cf_order',
      }),
    },
    mockEnv
  );
  assert.equal(resNonExistent.status, 404);
});

test('Cashfree verification regression: rejects underpayment, overpayment, wrong currency, unpaid orders, and confirms exact payment', async () => {
  const db = new DatabaseService(mockEnv);

  // 1. Underpayment: Provider reports 500 INR when 999 INR (99900 paise) is expected
  const underpaidOrderId = 'order_cf_underpaid_reg';
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Reg Underpaid Squad',
    plan: 'team_pass',
    problemStatement: 'Underpayment test',
    solutionMedium: 'software',
    captainName: 'Under Capt',
    captainEmail: 'cf.reg.under@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Under', email: 'cf.reg.under@example.com', is_captain: true }],
    fee: 999.00,
    orderId: underpaidOrderId,
    provider: 'cashfree',
  });
  const resUnderpaid = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'cashfree', orderId: underpaidOrderId }),
    },
    mockEnv
  );
  assert.equal(resUnderpaid.status, 400);
  const underpaidData = await resUnderpaid.json();
  assert.equal(underpaidData.success, false);
  assert.ok(underpaidData.error.includes('Amount mismatch'), `Expected Amount mismatch, got ${underpaidData.error}`);

  // 2. Overpayment: Provider reports 1500 INR when 999 INR (99900 paise) is expected
  const overpaidOrderId = 'order_cf_overpaid_reg';
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Reg Overpaid Squad',
    plan: 'team_pass',
    problemStatement: 'Overpayment test',
    solutionMedium: 'software',
    captainName: 'Over Capt',
    captainEmail: 'cf.reg.over@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Over', email: 'cf.reg.over@example.com', is_captain: true }],
    fee: 999.00,
    orderId: overpaidOrderId,
    provider: 'cashfree',
  });
  const resOverpaid = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'cashfree', orderId: overpaidOrderId }),
    },
    mockEnv
  );
  assert.equal(resOverpaid.status, 400);
  const overpaidData = await resOverpaid.json();
  assert.equal(overpaidData.success, false);
  assert.ok(overpaidData.error.includes('Amount mismatch'), `Expected Amount mismatch, got ${overpaidData.error}`);

  // 3. Wrong Currency: Provider reports USD instead of INR
  const wrongCurrencyOrderId = 'order_cf_wrong_currency_reg';
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Reg Wrong Currency Squad',
    plan: 'team_pass',
    problemStatement: 'Currency mismatch test',
    solutionMedium: 'software',
    captainName: 'Curr Capt',
    captainEmail: 'cf.reg.curr@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Curr', email: 'cf.reg.curr@example.com', is_captain: true }],
    fee: 999.00,
    orderId: wrongCurrencyOrderId,
    provider: 'cashfree',
  });
  const resWrongCurr = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'cashfree', orderId: wrongCurrencyOrderId }),
    },
    mockEnv
  );
  assert.equal(resWrongCurr.status, 400);
  const wrongCurrData = await resWrongCurr.json();
  assert.equal(wrongCurrData.success, false);
  assert.ok(wrongCurrData.error.includes('Invalid currency') || wrongCurrData.error.includes('Currency mismatch'), `Expected currency error, got ${wrongCurrData.error}`);

  // 4. Unpaid Order: Provider reports ACTIVE status instead of PAID
  const unpaidOrderId = 'order_cf_unpaid_reg';
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Reg Unpaid Squad',
    plan: 'team_pass',
    problemStatement: 'Unpaid status test',
    solutionMedium: 'software',
    captainName: 'Unpaid Capt',
    captainEmail: 'cf.reg.unpaid@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Unpaid', email: 'cf.reg.unpaid@example.com', is_captain: true }],
    fee: 999.00,
    orderId: unpaidOrderId,
    provider: 'cashfree',
  });
  const resUnpaid = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'cashfree', orderId: unpaidOrderId }),
    },
    mockEnv
  );
  assert.equal(resUnpaid.status, 400);
  const unpaidData = await resUnpaid.json();
  assert.equal(unpaidData.success, false);
  assert.ok(unpaidData.error.includes('expected PAID'), `Expected PAID status error, got ${unpaidData.error}`);

  // 5. Exact Valid Payment: Provider reports PAID, 499 INR matching trusted 49900 paise
  const validOrderId = 'order_cf_valid_exact_reg';
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Reg Valid Exact Squad',
    plan: 'team_pass',
    problemStatement: 'Valid exact payment test',
    solutionMedium: 'software',
    captainName: 'Valid Capt',
    captainEmail: 'cf.reg.validcapt@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Valid', email: 'cf.reg.validcapt@example.com', is_captain: true }],
    fee: 499.00,
    orderId: validOrderId,
    provider: 'cashfree',
  });
  const resValid = await app.request(
    '/api/payments/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'cashfree',
        orderId: validOrderId,
        // Browser cannot supply or override amount; verify endpoint ignores browser amounts
        amount: 1, // Attacker attempts to pass false amount in body
      }),
    },
    mockEnv
  );
  assert.equal(resValid.status, 200);
  const validData = await resValid.json();
  assert.equal(validData.success, true);
  assert.equal(validData.status, 'confirmed');

  // Verify status reflects success
  const statusRes = await app.request(`/api/payments/status/${validOrderId}`, {}, mockEnv);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(statusData.verified, true);
  assert.equal(statusData.status, 'success');
});

test('Duplicate webhook event processes idempotently without error', async () => {
  const orderId = 'order_rzp_dup_test';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Dup Webhook Squad',
    plan: 'team_pass',
    problemStatement: 'IoT Soil Sensor',
    solutionMedium: 'hardware',
    captainName: 'Dup Capt',
    captainEmail: 'dup@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Dup', email: 'dup@example.com', is_captain: true }],
    fee: 500.00,
    orderId,
    provider: 'razorpay',
  });

  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_dup_1',
          order_id: orderId,
          amount: 50000,
          currency: 'INR',
        },
      },
    },
  });

  const sig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, webhookPayload);

  // 1st webhook
  const res1 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.equal(data1.duplicate, false);

  // 2nd duplicate webhook
  const res2 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body: webhookPayload,
    },
    mockEnv
  );
  assert.equal(res2.status, 200);
  const data2 = await res2.json();
  assert.equal(data2.duplicate, true);
});

test('Refund webhook marks payment refunded and prevents out-of-order capture from reverting to success', async () => {
  const orderId = 'order_refund_test_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Refund Test Squad',
    plan: 'team_pass',
    problemStatement: 'Smart Grid Monitor',
    solutionMedium: 'software',
    captainName: 'Refund Capt',
    captainEmail: 'refund@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Refund', email: 'refund@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  const partialPayload = JSON.stringify({
    event: 'refund.processed',
    payload: {
      payment: { entity: { id: 'pay_rzp_ref_1', order_id: orderId, captured: true, refund_status: 'partial' } },
      refund: { entity: { id: 'rfnd_partial', amount: 20000, currency: 'INR', payment_id: 'pay_rzp_ref_1' } },
    },
  });
  const partial = await app.request('/api/payments/webhook/razorpay', {
    method: 'POST',
    headers: { 'x-razorpay-signature': generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, partialPayload) },
    body: partialPayload,
  }, mockEnv);
  assert.equal(partial.status, 200);
  assert.equal((await partial.json()).attemptStatus, 'partial_refund');
  assert.equal((await db.getPayment(orderId)).refunded_subunits, 20000);

  // 1. Process Refund Webhook
  const refundPayload = JSON.stringify({
    event: 'payment.refunded',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_ref_1',
          order_id: orderId,
        },
      },
    },
  });
  const refundSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, refundPayload);
  const refundRes = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': refundSig },
      body: refundPayload,
    },
    mockEnv
  );
  assert.equal(refundRes.status, 200);
  const refundData = await refundRes.json();
  assert.equal(refundData.attemptStatus, 'refunded');
  assert.equal(refundData.paymentStatus, 'refunded');
  assert.equal(refundData.status, 'refunded');

  // Verify payment is refunded
  const payment = await db.getPayment(orderId);
  assert.equal(payment.status, 'refunded');

  // 2. Out-of-order delayed capture webhook arrives later — must be REJECTED!
  const delayedCapturePayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_delayed_capture',
          order_id: orderId,
          amount: 99900,
          currency: 'INR',
        },
      },
    },
  });
  const captureSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, delayedCapturePayload);
  const delayedRes = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': captureSig },
      body: delayedCapturePayload,
    },
    mockEnv
  );
  assert.equal(delayedRes.status, 400);
  const delayedData = await delayedRes.json();
  assert.ok(delayedData.error.includes('Cannot transition payment') && delayedData.error.includes('terminal status'));
});

test('Currency mismatch in webhook is rejected with 400', async () => {
  const orderId = 'order_currency_mismatch';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Currency Mismatch Squad',
    plan: 'team_pass',
    problemStatement: 'Wind Turbine Control',
    solutionMedium: 'hardware',
    captainName: 'Curr Capt',
    captainEmail: 'curr@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Curr', email: 'curr@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  const mismatchPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_curr_mismatch',
          order_id: orderId,
          amount: 99900,
          currency: 'USD', // Mismatch! Expected INR
        },
      },
    },
  });

  const sig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, mismatchPayload);
  const res = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body: mismatchPayload,
    },
    mockEnv
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.ok(data.error.includes('Currency mismatch'));
});

test('Razorpay webhook: order.paid and payment.captured for the same order process idempotently without duplicate payment processing', async () => {
  const orderId = 'order_rzp_dup_pair_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Dup Pair Squad 1',
    plan: 'team_pass',
    problemStatement: 'Solar Microgrid',
    solutionMedium: 'hardware',
    captainName: 'Pair Capt',
    captainEmail: 'pair1@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Pair1', email: 'pair1@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Step 1: Razorpay delivers 'order.paid' webhook
  const orderPaidPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'order.paid',
    contains: ['order', 'payment'],
    payload: {
      order: {
        entity: {
          id: orderId,
          entity: 'order',
          amount: 99900,
          amount_paid: 99900,
          amount_due: 0,
          currency: 'INR',
          status: 'paid',
        },
      },
      payment: {
        entity: {
          id: 'pay_rzp_order_paid_1',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'captured',
          order_id: orderId,
        },
      },
    },
  });

  const orderPaidSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, orderPaidPayload);
  const res1 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': orderPaidSig },
      body: orderPaidPayload,
    },
    mockEnv
  );

  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.equal(data1.success, true);
  assert.equal(data1.processed, true);
  assert.equal(data1.duplicate, false);

  // Check DB state: payment success, team confirmed
  const pay1 = await db.getPayment(orderId);
  assert.equal(pay1.status, 'success');
  assert.equal(pay1.payment_id, 'pay_rzp_order_paid_1');

  // Step 2: Razorpay delivers 'payment.captured' for the exact same order
  const paymentCapturedPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'payment.captured',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_order_paid_1',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'captured',
          order_id: orderId,
        },
      },
    },
  });

  const paymentCapturedSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, paymentCapturedPayload);
  const res2 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': paymentCapturedSig },
      body: paymentCapturedPayload,
    },
    mockEnv
  );

  assert.equal(res2.status, 200);
  const data2 = await res2.json();
  assert.equal(data2.success, true);
  assert.equal(data2.processed, true);
  assert.equal(data2.duplicate, true); // Verified: Recognized as duplicate and handled idempotently

  // Check DB state: still success, team confirmed once
  const pay2 = await db.getPayment(orderId);
  assert.equal(pay2.status, 'success');
});

test('Razorpay webhook: payment.captured followed by order.paid for the same order processes idempotently without duplicate payment processing', async () => {
  const orderId = 'order_rzp_dup_pair_reverse';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Dup Pair Squad Reverse',
    plan: 'team_pass',
    problemStatement: 'Solar Microgrid Reverse',
    solutionMedium: 'hardware',
    captainName: 'Pair Capt Rev',
    captainEmail: 'pairrev@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'PairRev', email: 'pairrev@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Step 1: Razorpay delivers 'payment.captured' first
  const paymentCapturedPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'payment.captured',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_order_rev_1',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'captured',
          order_id: orderId,
        },
      },
    },
  });

  const paymentCapturedSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, paymentCapturedPayload);
  const res1 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': paymentCapturedSig },
      body: paymentCapturedPayload,
    },
    mockEnv
  );

  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.equal(data1.success, true);
  assert.equal(data1.processed, true);
  assert.equal(data1.duplicate, false);

  // Step 2: Razorpay delivers 'order.paid' next for the same order
  const orderPaidPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'order.paid',
    contains: ['order', 'payment'],
    payload: {
      order: {
        entity: {
          id: orderId,
          entity: 'order',
          amount: 99900,
          amount_paid: 99900,
          amount_due: 0,
          currency: 'INR',
          status: 'paid',
        },
      },
      payment: {
        entity: {
          id: 'pay_rzp_order_rev_1',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'captured',
          order_id: orderId,
        },
      },
    },
  });

  const orderPaidSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, orderPaidPayload);
  const res2 = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': orderPaidSig },
      body: orderPaidPayload,
    },
    mockEnv
  );

  assert.equal(res2.status, 200);
  const data2 = await res2.json();
  assert.equal(data2.success, true);
  assert.equal(data2.processed, true);
  assert.equal(data2.duplicate, true); // Verified: Recognized as duplicate

  const pay2 = await db.getPayment(orderId);
  assert.equal(pay2.status, 'success');
});

test('Razorpay webhook: order.paid with ONLY order entity (no payment entity) processes successfully', async () => {
  const orderId = 'order_rzp_order_entity_only';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Order Entity Only Squad',
    plan: 'team_pass',
    problemStatement: 'Wind Turbine',
    solutionMedium: 'software',
    captainName: 'Order Capt',
    captainEmail: 'orderonly@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'OrderCapt', email: 'orderonly@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  const orderOnlyPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'order.paid',
    contains: ['order'],
    payload: {
      order: {
        entity: {
          id: orderId,
          entity: 'order',
          amount: 99900,
          currency: 'INR',
          status: 'paid',
        },
      },
    },
  });

  const sig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, orderOnlyPayload);
  const res = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body: orderOnlyPayload,
    },
    mockEnv
  );

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.duplicate, false);

  const payment = await db.getPayment(orderId);
  assert.equal(payment.status, 'success');
});

test('Razorpay webhook: payment.failed event followed by legitimate successful retry does not incorrectly block successful payment', async () => {
  const orderId = 'order_rzp_retry_flow_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Retry Squad Phoenix',
    plan: 'team_pass',
    problemStatement: 'Atmospheric sensor network',
    solutionMedium: 'hybrid',
    captainName: 'Retry Captain',
    captainEmail: 'retrycapt@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Retry Capt', email: 'retrycapt@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Step 1: First payment attempt fails (e.g. card declined / insufficient funds / wrong OTP)
  const failedPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'payment.failed',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: 'pay_failed_attempt_1',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'failed',
          order_id: orderId,
          error_code: 'BAD_REQUEST_ERROR',
          error_description: 'Payment was declined by issuing bank',
        },
      },
    },
  });

  const failedSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, failedPayload);
  const failedRes = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': failedSig },
      body: failedPayload,
    },
    mockEnv
  );

  assert.equal(failedRes.status, 200);
  const failedData = await failedRes.json();
  assert.equal(failedData.success, true);
  assert.equal(failedData.processed, true);
  assert.equal(failedData.ignored, false);
  assert.equal(failedData.attemptStatus, 'failed');
  assert.equal(failedData.paymentStatus, 'processing');
  assert.equal(failedData.status, 'processing');

  // Verify DB state: payment recorded in processing state awaiting retry, and team is NOT confirmed
  const payFailed = await db.getPayment(orderId);
  assert.equal(payFailed.status, 'processing');

  // Step 2: Customer retries payment on the SAME order with valid UPI/NetBanking and succeeds!
  const retrySuccessPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'payment.captured',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: 'pay_successful_retry_2',
          entity: 'payment',
          amount: 99900,
          currency: 'INR',
          status: 'captured',
          order_id: orderId,
        },
      },
    },
  });

  const retrySig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, retrySuccessPayload);
  const retryRes = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': retrySig },
      body: retrySuccessPayload,
    },
    mockEnv
  );

  // CRITICAL: Retry must NOT be blocked! Must succeed with 200
  assert.equal(retryRes.status, 200);
  const retryData = await retryRes.json();
  assert.equal(retryData.success, true);
  assert.equal(retryData.processed, true);
  assert.equal(retryData.duplicate, false);
  assert.equal(retryData.attemptStatus, 'captured');
  assert.equal(retryData.paymentStatus, 'success');
  assert.equal(retryData.status, 'success');

  // Verify DB state: payment transitioned to 'success', team confirmed!
  const paySuccess = await db.getPayment(orderId);
  assert.equal(paySuccess.status, 'success');
  assert.equal(paySuccess.payment_id, 'pay_successful_retry_2');
  assert.ok(paySuccess.verified_at);

  // Step 3: Out-of-order delayed delivery of an old failed attempt does not downgrade 'success'
  // and the API response contract accurately exposes persisted state as success and ignored: true
  const lateFailedRes = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': failedSig },
      body: failedPayload,
    },
    mockEnv
  );
  assert.equal(lateFailedRes.status, 200);
  const lateFailedData = await lateFailedRes.json();
  assert.equal(lateFailedData.success, true);
  assert.equal(lateFailedData.processed, false); // Stale failure is not processed
  assert.equal(lateFailedData.ignored, true); // Stale failure is explicitly ignored
  assert.equal(lateFailedData.attemptStatus, 'failed');
  assert.equal(lateFailedData.paymentStatus, 'success');
  assert.equal(lateFailedData.status, 'success'); // Accurately reflects persisted payment state!
  assert.equal(lateFailedData.reason, 'stale_failure_ignored');

  const latePay = await db.getPayment(orderId);
  assert.equal(latePay.status, 'success'); // Protected: status remains success!
  assert.equal(latePay.payment_id, 'pay_successful_retry_2'); // Preserved!
});

test('Razorpay webhook: delayed payment.failed on refunded order reflects refunded status and ignored true', async () => {
  const orderId = 'order_rzp_refund_delayed_fail';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Refund Delayed Fail Squad',
    plan: 'team_pass',
    problemStatement: 'Solar Grid',
    solutionMedium: 'hardware',
    captainName: 'Refund Capt',
    captainEmail: 'refundfail@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'RefundCapt', email: 'refundfail@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'razorpay',
  });

  // Mark refunded
  await db.recordGatewayRefund({ provider: 'razorpay', orderId });
  const payRefunded = await db.getPayment(orderId);
  assert.equal(payRefunded.status, 'refunded');

  // Delayed payment.failed arrives for refunded order
  const failedPayload = JSON.stringify({
    entity: 'event',
    account_id: 'acc_test123',
    event: 'payment.failed',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: 'pay_failed_delayed_refund',
          order_id: orderId,
        },
      },
    },
  });

  const failedSig = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, failedPayload);
  const res = await app.request(
    '/api/payments/webhook/razorpay',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': failedSig },
      body: failedPayload,
    },
    mockEnv
  );

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.processed, false);
  assert.equal(data.ignored, true);
  assert.equal(data.attemptStatus, 'failed');
  assert.equal(data.paymentStatus, 'refunded');
  assert.equal(data.status, 'refunded'); // Accurately reflects terminal refunded state!
  assert.equal(data.reason, 'stale_failure_ignored');

  const payStillRefunded = await db.getPayment(orderId);
  assert.equal(payStillRefunded.status, 'refunded');
});

test('Cashfree webhook: PAYMENT_FAILED_WEBHOOK leaves order retryable in processing state and permits successful retry', async () => {
  const orderId = 'order_cf_retry_flow_1';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Retry Squad',
    plan: 'team_pass',
    problemStatement: 'Solar Grid',
    solutionMedium: 'hardware',
    captainName: 'CF Retry Capt',
    captainEmail: 'cfretry@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'CF Retry', email: 'cfretry@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'cashfree',
  });

  // Step 1: Failed attempt arrives via Cashfree webhook
  const failedPayload = JSON.stringify({
    type: 'PAYMENT_FAILED_WEBHOOK',
    event_time: new Date().toISOString(),
    data: {
      order: {
        order_id: orderId,
        order_amount: 999.00,
        order_currency: 'INR',
      },
      payment: {
        cf_payment_id: 11223344,
        payment_status: 'FAILED',
        payment_message: 'User cancelled transaction',
      },
    },
  });

  const timestamp1 = Math.floor(Date.now() / 1000).toString();
  const sig1 = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, timestamp1, failedPayload);
  const failedRes = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp1,
        'x-webhook-signature': sig1,
      },
      body: failedPayload,
    },
    mockEnv
  );

  assert.equal(failedRes.status, 200);
  const failedData = await failedRes.json();
  assert.equal(failedData.success, true);
  assert.equal(failedData.processed, true);
  assert.equal(failedData.ignored, false);
  assert.equal(failedData.attemptStatus, 'failed');
  assert.equal(failedData.paymentStatus, 'processing');
  assert.equal(failedData.status, 'processing');

  // Verify DB state: payment remains processing, team not confirmed
  const payFailed = await db.getPayment(orderId);
  assert.equal(payFailed.status, 'processing');

  // Step 2: Customer retries on SAME order and succeeds
  const successPayload = JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    event_time: new Date().toISOString(),
    data: {
      order: {
        order_id: orderId,
        order_amount: 999.00,
        order_currency: 'INR',
      },
      payment: {
        cf_payment_id: 55667788,
        payment_status: 'SUCCESS',
      },
    },
  });

  const timestamp2 = Math.floor(Date.now() / 1000).toString();
  const sig2 = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, timestamp2, successPayload);
  const successRes = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp2,
        'x-webhook-signature': sig2,
      },
      body: successPayload,
    },
    mockEnv
  );

  assert.equal(successRes.status, 200);
  const successData = await successRes.json();
  assert.equal(successData.success, true);
  assert.equal(successData.processed, true);
  assert.equal(successData.duplicate, false);
  assert.equal(successData.attemptStatus, 'captured');
  assert.equal(successData.paymentStatus, 'success');
  assert.equal(successData.status, 'success');

  const paySuccess = await db.getPayment(orderId);
  assert.equal(paySuccess.status, 'success');
  assert.equal(paySuccess.payment_id, '55667788');

  // Step 3: Delayed/stale PAYMENT_FAILED_WEBHOOK arrives after success
  const timestamp3 = Math.floor(Date.now() / 1000).toString();
  const sig3 = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, timestamp3, failedPayload);
  const lateRes = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp3,
        'x-webhook-signature': sig3,
      },
      body: failedPayload,
    },
    mockEnv
  );

  assert.equal(lateRes.status, 200);
  const lateData = await lateRes.json();
  assert.equal(lateData.success, true);
  assert.equal(lateData.processed, false);
  assert.equal(lateData.ignored, true);
  assert.equal(lateData.attemptStatus, 'failed');
  assert.equal(lateData.paymentStatus, 'success');
  assert.equal(lateData.status, 'success');
  assert.equal(lateData.reason, 'stale_failure_ignored');

  const payStillSuccess = await db.getPayment(orderId);
  assert.equal(payStillSuccess.status, 'success');
});

test('Cashfree webhook: delayed PAYMENT_FAILED_WEBHOOK on refunded order reflects refunded status and ignored true', async () => {
  const orderId = 'order_cf_refund_delayed_fail';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'CF Refund Delayed Squad',
    plan: 'team_pass',
    problemStatement: 'Solar Grid',
    solutionMedium: 'hardware',
    captainName: 'CF Refund Capt',
    captainEmail: 'cfrefund@example.com',
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'CF Refund', email: 'cfrefund@example.com', is_captain: true }],
    fee: 999.00,
    orderId,
    provider: 'cashfree',
  });

  const payment = await db.getPayment(orderId);
  await db.markPaymentSuccess({ orderId, paymentId: 'cashfree_refund_test' });
  const refund = async (refundId, amount) => {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const body = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: { refund: { refund_id: refundId, order_id: orderId, refund_amount: amount, refund_currency: 'INR', refund_status: 'SUCCESS' } },
    });
    const response = await app.request('/api/payments/webhook/cashfree', {
      method: 'POST',
      headers: {
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, timestamp, body),
      },
      body,
    }, mockEnv);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await refund('cf_ref_123', 399)).attemptStatus, 'partial_refund');
  assert.equal((await refund('cf_ref_123', 399)).duplicate, true);
  assert.equal((await db.getTeamById(payment.team_id)).amount_paid, 600);
  const refundData = await refund('cf_ref_124', 600);
  assert.equal(refundData.paymentStatus, 'refunded');
  assert.equal((await db.getTeamById(payment.team_id)).amount_paid, 0);

  const payRefunded = await db.getPayment(orderId);
  assert.equal(payRefunded.status, 'refunded');

  // Delayed PAYMENT_FAILED_WEBHOOK arrives for refunded order
  const failedPayload = JSON.stringify({
    type: 'PAYMENT_FAILED_WEBHOOK',
    event_time: new Date().toISOString(),
    data: {
      order: {
        order_id: orderId,
      },
      payment: {
        cf_payment_id: 99887766,
        payment_status: 'FAILED',
      },
    },
  });

  const timestamp2 = Math.floor(Date.now() / 1000).toString();
  const sig2 = generateCashfreeWebhookSig(mockEnv.CASHFREE_SECRET_KEY, timestamp2, failedPayload);
  const res = await app.request(
    '/api/payments/webhook/cashfree',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp2,
        'x-webhook-signature': sig2,
      },
      body: failedPayload,
    },
    mockEnv
  );

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.processed, false);
  assert.equal(data.ignored, true);
  assert.equal(data.attemptStatus, 'failed');
  assert.equal(data.paymentStatus, 'refunded');
  assert.equal(data.status, 'refunded');
  assert.equal(data.reason, 'stale_failure_ignored');

  const payStillRefunded = await db.getPayment(orderId);
  assert.equal(payStillRefunded.status, 'refunded');
});

test('Paid registration with Cashfree preference does not create an order until checkout', async () => {
  const paidEnv = mockEnv;

  const payload = {
    editionSlug: '2026',
    teamName: 'Cashfree Order Squad',
    plan: 'team_pass',
    problemStatementTitle: 'Drone delivery network',
    solutionMedium: 'hybrid',
    captainConsent: true, consents: requiredConsents,
    preferredProvider: 'cashfree',
    participants: [
      {
        name: 'CF Leader',
        email: 'cfleader@example.com',
        phone: '9876543210',
        college: 'Tech University',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
    ],
  };

  // Open registration for explicit testing
  const db = new DatabaseService(paidEnv);
  await db.updateConfig('2026', { status: 'REGISTRATION_OPEN', public_checkout_enabled: true, enabled_payment_gateways: ['razorpay', 'cashfree'], registration_close_at: '2027-12-31T23:59:59Z', registration_fee: 999.00 });

  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    paidEnv
  );
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.payment.required, true);
  assert.equal(data.payment.provider, 'cashfree');
  assert.equal(data.payment.fee, 499);
  assert.equal(data.payment.amountSubunits, 49900);
  assert.equal(data.payment.deferred, true);
  assert.equal(data.payment.orderId, undefined);
  assert.equal(data.payment.paymentSessionId, undefined);
  assert.equal(mockStorage.payments.some(row => row.team_id === data.teamId), false);

  // Reset config back to safe defaults (CLOSED, 999.00)
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED', public_checkout_enabled: false, registration_fee: 499.00 });
});

// ----------------------------------------------------------------------------
// 5. Reliability, Security & Limit Tests
// ----------------------------------------------------------------------------
test('Body size limit rejects payload > 100 KB with 413 Payload Too Large', async () => {
  const largeBlob = 'a'.repeat(105 * 1024); // 105 KB
  const res = await app.request(
    '/api/registrations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ large: largeBlob }),
    },
    mockEnv
  );
  assert.equal(res.status, 413);
  const data = await res.json();
  assert.ok(data.error.includes('Payload Too Large'));
});

test('Rate limiter rejects excessive requests beyond threshold with 429', async () => {
  const reqHeaders = {
    'Content-Type': 'application/json',
    'cf-connecting-ip': '198.51.100.42', // Isolated test IP
  };

  // Send 30 requests within limit
  for (let i = 0; i < 30; i++) {
    await app.request('/api/registrations', { method: 'POST', headers: reqHeaders, body: '{}' }, mockEnv);
  }

  // 31st request triggers rate limiter
  const resLimited = await app.request('/api/registrations', { method: 'POST', headers: reqHeaders, body: '{}' }, mockEnv);
  assert.equal(resLimited.status, 429);
  assert.ok(resLimited.headers.get('retry-after'));
  const data = await resLimited.json();
  assert.ok(data.error.includes('Rate limit exceeded'));
});

test('DatabaseService throws explicitly when live connection fails and mock storage is not enabled', async () => {
  await assert.rejects(async () => {
    const unconfiguredDb = new DatabaseService({
      ENVIRONMENT: 'production',
      USE_MOCK_STORAGE: 'false',
    });
    await unconfiguredDb.getEventConfig('2026');
  }, /Database unconfigured/);
});

test('Simulation mode is strictly prohibited in staging and production even if misconfigured', async () => {
  const stagingEnv = {
    ...mockEnv,
    ENVIRONMENT: 'staging',
    ALLOW_SIMULATED_PAYMENTS: 'true', // Accidental misconfiguration attempt
    CASHFREE_APP_ID: '',
    CASHFREE_SECRET_KEY: '',
    RAZORPAY_KEY_ID: '',
    RAZORPAY_KEY_SECRET: '',
  };

  const cfProvider = new CashfreeProvider(stagingEnv);
  await assert.rejects(async () => {
    await cfProvider.createOrder({
      teamId: 'team_staging_1',
      teamName: 'Staging Team',
      plan: 'team_pass',
      editionSlug: '2026',
      amount: 100,
      amountSubunits: 10000,
      currency: 'INR',
      customer: { name: 'A', email: 'a@a.com', phone: '1234567890' },
    });
  }, /Simulation mode is strictly prohibited/);

  await assert.rejects(async () => {
    await cfProvider.getOrder('cf_sim_test_order');
  }, /Simulated order verification is strictly prohibited/);

  const rzpProvider = new RazorpayProvider(stagingEnv);
  await assert.rejects(async () => {
    await rzpProvider.createOrder({
      teamId: 'team_staging_2',
      teamName: 'Staging Team 2',
      plan: 'team_pass',
      editionSlug: '2026',
      amount: 100,
      amountSubunits: 10000,
      currency: 'INR',
      customer: { name: 'A', email: 'a@a.com', phone: '1234567890' },
    });
  }, /Simulation mode is strictly prohibited/);

  const rzpSimVerified = await rzpProvider.verifyCheckout({
    orderId: 'order_sim_12345',
    paymentId: 'pay_sim_12345',
    signature: 'mock_sig',
  });
  assert.equal(rzpSimVerified, false, 'Simulated Razorpay order must not verify in staging');

  // Database mock storage rejection in staging/production
  const stagingDb = new DatabaseService({
    ENVIRONMENT: 'staging',
    USE_MOCK_STORAGE: 'true', // Misconfiguration attempt
  });
  await assert.rejects(async () => {
    await stagingDb.getEventConfig('2026');
  }, /Database unconfigured/);
});

test('GET /api/payments/status/:orderId rejects invalid format and never discloses PII', async () => {
  // 1. Invalid orderId format
  const resBadId = await app.request('/api/payments/status/bad%20id!', {}, mockEnv);
  assert.equal(resBadId.status, 400);

  // 2. Non-existent order
  const resNotFound = await app.request('/api/payments/status/order_not_found_123', {}, mockEnv);
  assert.equal(resNotFound.status, 404);

  // 3. Existing order status verification - strictly zero-PII
  const orderId = 'order_status_sec_test';
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Status Privacy Squad',
    plan: 'team_pass',
    problemStatement: 'Air quality mesh',
    solutionMedium: 'hardware',
    captainName: 'Secret Agent',
    captainEmail: 'classified@example.com',
    captainPhone: '9998887776',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Secret Agent', email: 'classified@example.com', phone: '9998887776', is_captain: true }],
    fee: 0,
    orderId,
    provider: 'free_exemption',
  });

  const resStatus = await app.request(`/api/payments/status/${orderId}`, {}, mockEnv);
  assert.equal(resStatus.status, 200);
  const data = await resStatus.json();
  assert.equal(data.success, true);
  assert.equal(data.orderId, orderId);
  assert.equal(data.verified, true);

  // Confirm NO participant PII or internal fields leaked
  assert.equal(data.teamId, undefined);
  assert.equal(data.captain, undefined);
  assert.equal(data.email, undefined);
  assert.equal(data.participants, undefined);
  assert.equal(data.problemStatement, undefined);
  assert.equal(data.phone, undefined);
});

test('confirmed squad payment remains displayed when a newer checkout attempt is unfinished', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const captainEmail = `paid-captain-${suffix}@example.com`;
  const oldOrderId = `order_paid_${suffix}`;

  const captain = await db.signUpUser({
    email: captainEmail,
    password: 'SafePassword123!',
    fullName: 'Paid Captain', consents: requiredConsents,
    role: 'captain',
  });
  const created = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Confirmed Payment Squad ${suffix}`,
    plan: 'team_pass',
    problemStatement: 'Payment status consistency',
    solutionMedium: 'software',
    captainName: 'Paid Captain',
    captainEmail,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Paid Captain', email: captainEmail, phone: '9876543210', is_captain: true }],
    fee: 999,
    orderId: oldOrderId,
    provider: 'razorpay',
  });
  await db.createPaymentAttempt({
    teamId: created.team_id,
    editionSlug: '2026',
    provider: 'cashfree',
    orderId: `order_unfinished_${suffix}`,
    amount: 999,
    amountSubunits: 99900,
    currency: 'INR',
    receipt: `RCPT-${suffix}`,
  });
  await db.markPaymentSuccess({ orderId: oldOrderId, capturedAmountSubunits: 99900, capturedCurrency: 'INR' });

  const response = await app.request('/api/squad/payment', {
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.team.status, 'confirmed');
  assert.equal(data.team.payment.orderId, oldOrderId);
  assert.equal(data.team.payment.status, 'success');
});

test('adding a captain account as a squad member demotes only its builder role', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const captainEmail = `roster-owner-${suffix}@example.com`;
  const invitedEmail = `invited-captain-${suffix}@example.com`;
  const team = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Roster Role Squad ${suffix}`,
    plan: 'team_pass',
    problemStatement: 'Role integrity',
    solutionMedium: 'software',
    captainName: 'Roster Owner',
    captainEmail,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Roster Owner', email: captainEmail, phone: '9876543210', is_captain: true }],
    fee: 0,
    orderId: null,
    provider: 'free_exemption',
  });
  const invited = await db.signUpUser({
    email: invitedEmail,
    password: 'SafePassword123!',
    fullName: 'Invited Captain', consents: requiredConsents,
    role: 'captain',
  });

  const member = await db.addParticipantToSquad(team.team_id, '2026', {
    name: 'Invited Captain', email: invitedEmail, phone: '9876543211', college: 'Tech University', degree: 'B.Tech', graduationYear: 2026,
  });
  assert.equal(member.is_captain, false);
  assert.equal((await db.getProfile(invited.user.id)).role, 'participant');
});

test('Staging and production fail closed (500) if RATE_LIMITER binding is missing', async () => {
  const stagingEnvWithoutLimiter = {
    ...mockEnv,
    ENVIRONMENT: 'staging',
    RATE_LIMITER_30_60: undefined,
  };

  const res = await app.request('/api/registrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ editionSlug: '2026' }),
  }, stagingEnvWithoutLimiter);

  assert.equal(res.status, 500);
  const data = await res.json();
  assert.equal(data.success, false);
  assert.ok(data.error.includes('Security controls unconfigured'));
});

test('Staging and production fail closed (500) if RATE_LIMITER binding is malformed', async () => {
  const prodEnvMalformedLimiter = {
    ...mockEnv,
    ENVIRONMENT: 'production',
    RATE_LIMITER: { notLimit: true }, // Missing .limit function
  };

  const res = await app.request('/api/payments/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  }, prodEnvMalformedLimiter);

  assert.equal(res.status, 500);
  const data = await res.json();
  assert.equal(data.success, false);
  assert.ok(data.error.includes('Security controls unconfigured'));
});

test('Staging and production fail closed (500) if RATE_LIMITER binding throws error', async () => {
  const stagingEnvThrowingLimiter = {
    ...mockEnv,
    ENVIRONMENT: 'staging',
    RATE_LIMITER_30_60: {
      limit: async () => {
        throw new Error('Cloudflare internal edge RPC error');
      },
    },
  };

  const res = await app.request('/api/registrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ editionSlug: '2026' }),
  }, stagingEnvThrowingLimiter);

  assert.equal(res.status, 500);
  const data = await res.json();
  assert.equal(data.success, false);
  assert.ok(data.error.includes('Rate limit check failed'));
});

test('Edge RATE_LIMITER binding is invoked with client IP and path key and enforces 429', async () => {
  let invokedKey = null;
  const mockCfLimiter = {
    limit: async ({ key }) => {
      invokedKey = key;
      return { success: false }; // Simulate limit exceeded
    },
  };

  const stagingEnvWithLimiter = {
    ...mockEnv,
    ENVIRONMENT: 'staging',
    RATE_LIMITER_30_60: mockCfLimiter,
  };

  const res = await app.request('/api/registrations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': '203.0.113.195',
    },
    body: JSON.stringify({ editionSlug: '2026' }),
  }, stagingEnvWithLimiter);

  assert.equal(res.status, 429);
  assert.equal(invokedKey, '203.0.113.195:/api/registrations');
  assert.equal(res.headers.get('retry-after'), '60');
  const data = await res.json();
  assert.equal(data.success, false);
  assert.ok(data.error.includes('Too many requests'));
});

test('Payment status rate limiting uses the route template for every order', async () => {
  const keys = [];
  const env = {
    ...mockEnv,
    ENVIRONMENT: 'staging',
    RATE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: false }; } },
  };

  for (const orderId of ['order_first', 'order_second']) {
    const response = await app.request(`/api/payments/status/${orderId}`, {
      headers: { 'cf-connecting-ip': '203.0.113.196' },
    }, env);
    assert.equal(response.status, 429);
  }
  assert.deepEqual(keys, Array(2).fill('203.0.113.196:/api/payments/status/:orderId'));
});

// ----------------------------------------------------------------------------
// 6. Route Audit: Temporary Test-Checkout Endpoints Are No Longer Registered
// ----------------------------------------------------------------------------
test('Route Audit: Temporary test-checkout create-order endpoint is not registered (404)', async () => {
  const res = await app.request(
    '/api/admin/test-checkout/create-order',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
      },
      body: JSON.stringify({}),
    },
    mockEnv
  );
  assert.equal(res.status, 404);
});

test('Route Audit: Temporary test-checkout cleanup endpoint is not registered (404)', async () => {
  const res = await app.request(
    '/api/admin/test-checkout/order/order_fake_123',
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
      },
    },
    mockEnv
  );
  assert.equal(res.status, 404);
});

// ----------------------------------------------------------------------------
// 7. Dynamic URL & Webhook Configuration in CashfreeProvider
// ----------------------------------------------------------------------------
test('CashfreeProvider resolves notifyUrl and returnUrl dynamically from environment', () => {
  // Test 1: Explicit overrides
  const customProvider = new CashfreeProvider({
    CASHFREE_APP_ID: 'TEST_app_123',
    CASHFREE_SECRET_KEY: 'secret_123',
    CASHFREE_NOTIFY_URL: 'https://custom-api.domain.com/webhooks/cashfree',
    CASHFREE_RETURN_URL: 'https://custom-frontend.domain.com/checkout/complete?order_id={order_id}',
  });
  assert.equal(customProvider.getNotifyUrl(), 'https://custom-api.domain.com/webhooks/cashfree');
  assert.equal(customProvider.getReturnUrl(), 'https://custom-frontend.domain.com/checkout/complete?order_id={order_id}');

  // Test 2: Derived from API_BASE_URL and PUBLIC_SITE_URL
  const derivedProvider = new CashfreeProvider({
    CASHFREE_APP_ID: 'TEST_app_123',
    CASHFREE_SECRET_KEY: 'secret_123',
    API_BASE_URL: 'https://api.vayuthon.org/',
    PUBLIC_SITE_URL: 'https://vayuthon.org/',
  });
  assert.equal(derivedProvider.getNotifyUrl(), 'https://api.vayuthon.org/api/payments/webhook/cashfree');
  assert.equal(derivedProvider.getReturnUrl(), 'https://vayuthon.org/registration/status?order_id={order_id}');

  // Test 3: Unconfigured environment yields empty URL strings (no hardcoded URLs)
  const unconfiguredProvider = new CashfreeProvider({
    CASHFREE_APP_ID: 'TEST_app_123',
    CASHFREE_SECRET_KEY: 'secret_123',
    ENVIRONMENT: 'production',
  });
  assert.equal(unconfiguredProvider.getNotifyUrl(), '');
  assert.equal(unconfiguredProvider.getReturnUrl(), '');

  // Test 4: Trailing slash normalization
  const normalizedProvider = new CashfreeProvider({
    CASHFREE_APP_ID: 'TEST_app_123',
    CASHFREE_SECRET_KEY: 'secret_123',
    API_BASE_URL: 'https://api.mycustomdomain.com///',
    PUBLIC_SITE_URL: 'https://mycustomdomain.com///',
  });
  assert.equal(normalizedProvider.getNotifyUrl(), 'https://api.mycustomdomain.com/api/payments/webhook/cashfree');
  assert.equal(normalizedProvider.getReturnUrl(), 'https://mycustomdomain.com/registration/status?order_id={order_id}');
});

test('Cashfree createOrder passes dynamically configured return_url and notify_url to gateway API', async () => {
  let capturedBody = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('cashfree.com/pg/orders')) {
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          order_id: capturedBody.order_id,
          order_amount: capturedBody.order_amount,
          order_currency: capturedBody.order_currency,
          payment_session_id: 'session_live_test_123',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(input, init);
  };

  try {
    const customEnv = {
      CASHFREE_APP_ID: 'LIVE_CF_APP_ID',
      CASHFREE_SECRET_KEY: 'LIVE_CF_SECRET_KEY',
      ENVIRONMENT: 'production',
      ALLOW_SIMULATED_PAYMENTS: 'false',
      PUBLIC_SITE_URL: 'https://new-custom-portal.org',
      API_BASE_URL: 'https://api.new-custom-portal.org',
    };

    const provider = new CashfreeProvider(customEnv);
    await provider.createOrder({
      teamId: 'team_url_test_1',
      teamName: 'URL Squad',
      plan: 'team_pass',
      editionSlug: '2026',
      amount: 999,
      amountSubunits: 99900,
      currency: 'INR',
      customer: { name: 'Captain', email: 'capt@test.org', phone: '9999999999' },
    });

    assert.ok(capturedBody !== null);
    assert.equal(capturedBody.order_meta.return_url, 'https://new-custom-portal.org/registration/status?order_id={order_id}');
    assert.equal(capturedBody.order_meta.notify_url, 'https://api.new-custom-portal.org/api/payments/webhook/cashfree');
    assert.equal(capturedBody.order_meta.payment_methods, 'upi');

    // Also verify explicit overrides take precedence while preserving UPI-only restriction
    const overrideEnv = {
      ...customEnv,
      CASHFREE_RETURN_URL: 'https://override.com/finish?order_id={order_id}',
      CASHFREE_NOTIFY_URL: 'https://override.com/hook',
    };
    const overrideProvider = new CashfreeProvider(overrideEnv);
    await overrideProvider.createOrder({
      teamId: 'team_url_test_2',
      teamName: 'Override Squad',
      plan: 'team_pass',
      editionSlug: '2026',
      amount: 999,
      amountSubunits: 99900,
      currency: 'INR',
      customer: { name: 'Captain', email: 'capt@test.org', phone: '9999999999' },
    });

    assert.equal(capturedBody.order_meta.return_url, 'https://override.com/finish?order_id={order_id}');
    assert.equal(capturedBody.order_meta.notify_url, 'https://override.com/hook');
    assert.equal(capturedBody.order_meta.payment_methods, 'upi');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Cashfree getOrder returns the reusable checkout session for an active order', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('api.cashfree.com/pg/orders/order_active_retry')) {
      return new Response(JSON.stringify({
        order_id: 'order_active_retry',
        order_status: 'ACTIVE',
        order_amount: 999,
        order_currency: 'INR',
        cf_order_id: 'cf_active_retry',
        payment_session_id: 'session_active_retry',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return originalFetch(input);
  };

  try {
    const provider = new CashfreeProvider({
      CASHFREE_APP_ID: 'LIVE_CF_APP_ID',
      CASHFREE_SECRET_KEY: 'LIVE_CF_SECRET_KEY',
      ENVIRONMENT: 'production',
      ALLOW_SIMULATED_PAYMENTS: 'false',
    });
    const order = await provider.getOrder('order_active_retry');
    assert.equal(order.status, 'ACTIVE');
    assert.equal(order.paymentSessionId, 'session_active_retry');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('payment webhook reports a temporary processing failure and accepts a later retry', async (t) => {
  const orderId = 'order_retryable_webhook';
  const original = DatabaseService.prototype.markPaymentSuccess;
  let attempts = 0;
  t.mock.method(DatabaseService.prototype, 'markPaymentSuccess', async function (capture) {
    if (capture.orderId !== orderId) return original.call(this, capture);
    if (++attempts === 1) throw new Error('Internal detail must not reach the gateway');
    return { success: true, duplicate: true };
  });

  const body = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_retryable_webhook', order_id: orderId, amount: 49900, currency: 'INR' } } },
  });
  const signature = generateRazorpayWebhookSig(mockEnv.RAZORPAY_WEBHOOK_SECRET, body);
  const deliver = () => app.request('/api/payments/webhook/razorpay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signature },
    body,
  }, mockEnv);

  const failure = await deliver();
  assert.equal(failure.status, 503);
  const response = await failure.json();
  assert.equal(response.error, 'Payment processing temporarily unavailable');
  assert.match(response.reference, /^[a-f0-9-]{36}$/);
  const retry = await deliver();
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).duplicate, true);
});
