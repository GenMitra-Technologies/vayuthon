import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import { seedRoundFixture } from './helpers/jury-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import worker from '../src/index.ts';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { authRouter } from '../src/routes/auth.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { judgeRouter } from '../src/routes/judge.ts';
import { mentorRouter } from '../src/routes/mentor.ts';
import { adminRouter } from '../src/routes/admin.ts';
import { helpdeskRouter } from '../src/routes/helpdesk.ts';
import { volunteerRouter } from '../src/routes/volunteer.ts';
import { coordinatorRouter } from '../src/routes/coordinator.ts';
import { onboarderRouter } from '../src/routes/onboarder.ts';
import { ambassadorsRouter } from '../src/routes/ambassadors.ts';

const mockEnv = {
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  ENVIRONMENT: 'test', CONSENT_HASH_SALT: consentTestSalt,
  EDITION_SLUG: '2026',
  ADMIN_API_TOKEN: 'test_super_secure_admin_token_length_32_plus_chars!',
  RAZORPAY_KEY_ID: 'rzp_test_roles',
  RAZORPAY_KEY_SECRET: 'test_roles_secret',
};

const app = new Hono();
app.route('/api/auth', authRouter);
app.route('/api/ambassadors', ambassadorsRouter);
app.route('/api/squad', squadRouter);
app.route('/api/judge', judgeRouter);
app.route('/api/mentor', mentorRouter);
app.route('/api/volunteer', volunteerRouter);
app.route('/api/helpdesk', helpdeskRouter);
app.route('/api/coordinator', coordinatorRouter);
app.route('/api/onboarder', onboarderRouter);
app.route('/api/admin', adminRouter);

test('Public signup rejects missing and invalid mobile numbers', async () => {
  for (const phone of [undefined, '', '987654321', '5876543210', '98765abcde']) {
    const response = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'mobile-validation@example.com',
        password: 'public-user-password',
        fullName: 'Public User',
        consents: requiredConsents,
        phone,
      }),
    }, mockEnv);
    assert.equal(response.status, 400);
    const payload = await response.json();
    assert.deepEqual(payload.details.map(({ field }) => field), ['phone']);
  }
});

test('Public Auth signup cannot create an ambassador-access session', async () => {
  const email = `public_role_${Date.now()}@example.com`;
  const response = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'public-user-password', fullName: 'Public User', phone: '9876543210', consents: requiredConsents, role: 'admin' }),
  }, mockEnv);
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.equal(payload.user.role, 'participant');
  const dashboard = await app.request('/api/ambassadors/me', { headers: { Authorization: `Bearer ${payload.session.access_token}` } }, mockEnv);
  assert.equal(dashboard.status, 403);
});

test('Auth: Register new user succeeds and returns session & role', async () => {
  const email = `captain_${Date.now()}@example.com`;
  const res = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
        fullName: 'Captain Kirk', consents: requiredConsents,
        role: 'captain',
        phone: '9876543210',
      }),
    },
    mockEnv
  );

  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.user.email, email);
  assert.equal(data.user.role, 'captain');
  assert.ok(data.session.access_token);
});

test('Auth: Duplicate registration is rejected with 409 Conflict', async () => {
  const email = `duplicate_${Date.now()}@example.com`;
  await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
        fullName: 'First Register', phone: '9876543210', consents: requiredConsents,
        role: 'participant',
      }),
    },
    mockEnv
  );

  const resDup = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
        fullName: 'Second Register', phone: '9876543210', consents: requiredConsents,
        role: 'participant',
      }),
    },
    mockEnv
  );

  assert.equal(resDup.status, 409);
  const data = await resDup.json();
  assert.equal(data.success, false);
});

test('Auth: Login with valid public-registration credentials succeeds as participant', async () => {
  const email = `login_user_${Date.now()}@example.com`;
  await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'securePassword123',
        fullName: 'Login Tester', phone: '9876543210', consents: requiredConsents,
        // Public sign-up intentionally cannot create a staff account.
        role: 'judge',
      }),
    },
    mockEnv
  );

  const resLogin = await app.request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'securePassword123',
      }),
    },
    mockEnv
  );

  assert.equal(resLogin.status, 200);
  const data = await resLogin.json();
  assert.equal(data.success, true);
  assert.equal(data.user.role, 'participant');
  assert.ok(data.session.access_token);
});

test('Auth: Login with incorrect password returns 401 Unauthorized', async () => {
  const email = `wrong_pass_${Date.now()}@example.com`;
  await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'correctPassword123',
        fullName: 'Password Tester', phone: '9876543210', consents: requiredConsents,
      }),
    },
    mockEnv
  );

  const resBad = await app.request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'incorrectPassword',
      }),
    },
    mockEnv
  );

  assert.equal(resBad.status, 401);
});

test('Auth: GET /api/auth/me returns profile when authenticated, 401 when missing', async () => {
  const resNoAuth = await app.request('/api/auth/me', {}, mockEnv);
  assert.equal(resNoAuth.status, 401);

  const email = `me_user_${Date.now()}@example.com`;
  const regRes = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'mypassword123',
        fullName: 'Me Profile User', consents: requiredConsents,
        phone: '9988776655',
      }),
    },
    mockEnv
  );
  const { session } = await regRes.json();

  const resAuth = await app.request(
    '/api/auth/me',
    { headers: { Authorization: `Bearer ${session.access_token}` } },
    mockEnv
  );
  assert.equal(resAuth.status, 200);
  const meData = await resAuth.json();
  assert.equal(meData.success, true);
  assert.equal(meData.user.email, email);
  assert.equal(meData.user.fullName, 'Me Profile User');
});

test('Auth: Password changes require a fresh, single-use recovery token', async () => {
  const email = `forgot_pass_${Date.now()}@example.com`;
  const regRes = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'oldPassword123',
        fullName: 'Forgot Password Tester', phone: '9876543210', consents: requiredConsents,
      }),
    },
    mockEnv
  );
  assert.equal(regRes.status, 201);
  const { session } = await regRes.json();

  // 1. Request forgot password
  const forgotRes = await app.request(
    '/api/auth/forgot-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    },
    mockEnv
  );
  assert.equal(forgotRes.status, 200);
  const forgotData = await forgotRes.json();
  assert.equal(forgotData.success, true);

  const password = 'brandNewPassword123';
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` };
  const post = (endpoint, body) => app.request(`/api/auth/${endpoint}`, {
    method: 'POST', headers, body: JSON.stringify(body),
  }, mockEnv);

  assert.equal((await post('reset-password', { password })).status, 404);
  assert.equal((await post('recover-password', { password, tokenHash: session.access_token })).status, 400);

  const tokenHash = crypto.randomUUID();
  const user = mockStorage.users.find((candidate) => candidate.email === email);
  mockStorage.passwordRecoveryTokens.set(tokenHash, { userId: user.id, expiresAt: Date.now() + 60_000 });
  assert.equal((await post('recover-password', { password, tokenHash })).status, 200);
  assert.equal((await post('recover-password', { password: 'replayedPassword123', tokenHash })).status, 400);

  // 3. Login with old password fails
  const oldLoginRes = await app.request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'oldPassword123' }),
    },
    mockEnv
  );
  assert.equal(oldLoginRes.status, 401);

  // 4. Login with new password succeeds
  const newLoginRes = await app.request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'brandNewPassword123' }),
    },
    mockEnv
  );
  assert.equal(newLoginRes.status, 200);
  const newLoginData = await newLoginRes.json();
  assert.equal(newLoginData.success, true);
});

test('Role Guard: Judge endpoints reject participant role with 403 Forbidden', async () => {
  const email = `builder_${Date.now()}@example.com`;
  const regRes = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
        fullName: 'Just a Builder', phone: '9876543210', consents: requiredConsents,
        role: 'participant',
      }),
    },
    mockEnv
  );
  const { session } = await regRes.json();

  const resJudge = await app.request(
    '/api/judge/teams',
    { headers: { Authorization: `Bearer ${session.access_token}` } },
    mockEnv
  );
  assert.equal(resJudge.status, 403);
});

test('Volunteer: manual participant check-in endpoint is unavailable', async () => {
  const db = new DatabaseService(mockEnv);
  const account = await db.signUpUser({
    email: `volunteer_${Date.now()}@example.com`,
    password: 'volunteerPassword123',
    fullName: 'QR Desk Volunteer', consents: requiredConsents,
    role: 'volunteer',
  });

  const response = await app.request(
    '/api/volunteer/checkin',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${account.session.access_token}`,
      },
      body: JSON.stringify({ participantId: 'a0000000-0000-0000-0000-000000000001', checkedIn: true }),
    },
    mockEnv
  );

  assert.equal(response.status, 404);
});

test('Volunteer: overview summary does not load the arrival roster', async () => {
  const db = new DatabaseService(mockEnv);
  const account = await db.signUpUser({
    email: `volunteer_summary_${Date.now()}@example.com`,
    password: 'volunteerPassword123',
    fullName: 'Volunteer Summary', consents: requiredConsents,
    role: 'volunteer',
  });

  const response = await app.request(
    '/api/volunteer/roster?summary=true',
    { headers: { Authorization: `Bearer ${account.session.access_token}` } },
    mockEnv,
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.deepEqual(body.participants, []);
  assert.equal(typeof body.totalParticipants, 'number');
  assert.equal(typeof body.checkedInCount, 'number');
  assert.equal(body.pendingCount, body.totalParticipants - body.checkedInCount);
});

test('Onboarder: provisions a captain who can complete spot registration after public closure', async () => {
  const db = new DatabaseService(mockEnv);
  const onboarder = await db.signUpUser({
    email: `onboarder_${Date.now()}@example.com`,
    password: 'onboarderPassword123',
    fullName: 'On-site Registration Desk', consents: requiredConsents,
    role: 'onboarder',
  });
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await db.updateConfig('2026', {
    status: 'REGISTRATION_CLOSED',
    spot_registration_enabled: true,
    spot_registration_surcharge: 299,
  });

  const captainEmail = `walkin_${suffix}@example.com`;
  const provisionResponse = await app.request(
    '/api/onboarder/captains',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${onboarder.session.access_token}`,
      },
      body: JSON.stringify({
        fullName: 'Walk-in Captain', consents: requiredConsents, email: captainEmail, password: 'captainPassword123', phone: '9876543210', organization: 'Vayuthon Institute',
      }),
    },
    mockEnv,
  );

  assert.equal(provisionResponse.status, 201);
  const captain = await db.signInUser({ email: captainEmail, password: 'captainPassword123' });
  const response = await app.request('/api/squad/spot-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${captain.session.access_token}` },
    body: JSON.stringify({
      plan: 'team_pass', expectedPrice: 798,
      teamName: `Walk-in Squad ${suffix}`, problemStatementTitle: 'Make on-site registration reliable', solutionMedium: 'software', captainConsent: true, consents: requiredConsents, preferredProvider: 'cash_on_site',
      participants: [{ name: 'Walk-in Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
    }),
  }, mockEnv);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.status, 'pending_payment');
  assert.equal(body.payment.provider, 'cash_on_site');
  assert.equal(body.payment.fee, 798);
  assert.equal(body.payment.plan.id, 'team_pass');
});

test('Cash-on-site squads receive no check-in pass until an onboarder confirms payment', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const onboarder = await db.signUpUser({
    email: `cash_desk_${suffix}@example.com`, password: 'onboarderPassword123', fullName: 'Cash Desk', consents: requiredConsents, role: 'onboarder',
  });
  const volunteer = await db.signUpUser({
    email: `cash_volunteer_${suffix}@example.com`, password: 'volunteerPassword123', fullName: 'Arrival Volunteer', consents: requiredConsents, role: 'volunteer',
  });
  const captainEmail = `cash_captain_${suffix}@example.com`;
  const captain = await db.signUpUser({
    email: captainEmail, password: 'captainPassword123', fullName: 'Cash Captain', consents: requiredConsents, role: 'captain', spotRegistrationAuthorized: true,
  });
  await db.updateConfig('2026', {
    status: 'REGISTRATION_CLOSED', spot_registration_enabled: true, spot_registration_surcharge: 299, spot_registration_payment_mode: 'both',
  });

  const registration = await app.request('/api/squad/spot-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${captain.session.access_token}` },
    body: JSON.stringify({
      plan: 'team_pass', expectedPrice: 798,
      teamName: `Cash-gated Squad ${suffix}`, problemStatementTitle: 'Gate QR passes on payment confirmation', solutionMedium: 'software', captainConsent: true, consents: requiredConsents, preferredProvider: 'cash_on_site',
      participants: [{ name: 'Cash Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
    }),
  }, mockEnv);
  assert.equal(registration.status, 201);
  const registered = await registration.json();
  assert.equal(registered.status, 'pending_payment');

  const hiddenPass = await app.request('/api/squad/checkin-pass', {
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(hiddenPass.status, 403);
  assert.equal((await hiddenPass.json()).code, 'PAYMENT_PENDING');

  // A pre-existing token must still be rejected by the volunteer scanner.
  const storedPass = await db.getCheckinPassForUser(captainEmail);
  const beforePaymentScan = await app.request('/api/volunteer/checkin-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${volunteer.session.access_token}` },
    body: JSON.stringify({ token: storedPass.checkin_token }),
  }, mockEnv);
  assert.equal(beforePaymentScan.status, 409);
  assert.equal((await beforePaymentScan.json()).code, 'PAYMENT_PENDING');

  const confirmation = await app.request(`/api/onboarder/cash-payments/${registered.payment.orderId}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${onboarder.session.access_token}` },
    body: JSON.stringify({ method: 'cash' }),
  }, mockEnv);
  assert.equal(confirmation.status, 200);

  const paidReceipt = await app.request('/api/squad/receipt', {
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(paidReceipt.status, 200);
  const { receipt } = await paidReceipt.json();
  assert.equal(receipt.payment.plan, 'team_pass');
  assert.equal(receipt.payment.amount, 798);
  assert.equal(receipt.payment.spotRegistrationSurcharge, 299);

  const issuedPass = await app.request('/api/squad/checkin-pass', {
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(issuedPass.status, 200);
  const pass = await issuedPass.json();
  assert.equal(pass.pass.token, storedPass.checkin_token);

  const paidScan = await app.request('/api/volunteer/checkin-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${volunteer.session.access_token}` },
    body: JSON.stringify({ token: pass.pass.token }),
  }, mockEnv);
  assert.equal(paidScan.status, 200);
  assert.equal((await paidScan.json()).success, true);
});

test('Squad: expired Cashfree payment can create a fresh checkout attempt', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const captainEmail = `retry_cashfree_${suffix}@example.com`;
  const captain = await db.signUpUser({
    email: captainEmail,
    password: 'captainPassword123',
    fullName: 'Retry Captain', consents: requiredConsents,
    role: 'captain',
    phone: '9876543210',
  });

  await db.updateConfig('2026', {
    public_checkout_enabled: true,
    enabled_payment_gateways: ['cashfree'],
  });
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Retry Squad ${suffix}`,
    problemStatement: 'Recover interrupted gateway payments',
    solutionMedium: 'software',
    captainName: 'Retry Captain',
    captainEmail,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Retry Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduation_year: 2026, is_captain: true }],
    fee: 999,
    orderId: `expired_order_${suffix}`,
    provider: 'cashfree',
  });

  const response = await app.request('/api/squad/payment/retry', {
    method: 'POST',
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.status, 'pending_payment');
  assert.equal(body.payment.provider, 'cashfree');
  assert.equal(body.payment.reused, false);
  assert.ok(body.payment.orderId.startsWith('cf_sim_'));
  assert.ok(body.payment.paymentSessionId.startsWith('session_sim_'));

  const team = await db.getTeamForUser(captain.user.id, captainEmail);
  assert.equal(team.payments.length, 2);
  assert.ok(team.payments.some((payment) => payment.order_id === body.payment.orderId));

  await db.updateConfig('2026', { public_checkout_enabled: false, enabled_payment_gateways: ['razorpay', 'cashfree'] });
});

test('Captain: pending Razorpay order can be reopened with secure checkout details', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const captainEmail = `retry_razorpay_${suffix}@example.com`;
  const captain = await db.signUpUser({
    email: captainEmail,
    password: 'captainPassword123',
    fullName: 'Razorpay Retry Captain', consents: requiredConsents,
    role: 'captain',
    phone: '9876543210',
  });

  await db.updateConfig('2026', { public_checkout_enabled: true, enabled_payment_gateways: ['razorpay', 'cashfree'] });
  const orderId = `order_retry_rzp_${suffix}`;
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Razorpay Retry Squad ${suffix}`,
    problemStatement: 'Recover an interrupted Razorpay checkout',
    solutionMedium: 'software',
    captainName: 'Razorpay Retry Captain',
    captainEmail,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Razorpay Retry Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduation_year: 2026, is_captain: true }],
    fee: 999,
    orderId,
    provider: 'razorpay',
  });

  const response = await app.request('/api/squad/payment/retry', {
    method: 'POST',
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.payment.provider, 'razorpay');
  assert.equal(body.payment.orderId, orderId);
  assert.equal(body.payment.checkoutKeyId, mockEnv.RAZORPAY_KEY_ID);
  assert.equal(body.payment.amountSubunits, 99900);
  assert.equal(body.payment.reused, true);

  const optionsResponse = await app.request('/api/squad/payment/gateways', {
    headers: { Authorization: `Bearer ${captain.session.access_token}` },
  }, mockEnv);
  assert.equal(optionsResponse.status, 200);
  assert.deepEqual((await optionsResponse.json()).gateways, ['razorpay', 'cashfree']);

  const switchResponse = await app.request('/api/squad/payment/retry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${captain.session.access_token}` },
    body: JSON.stringify({ provider: 'cashfree' }),
  }, mockEnv);
  assert.equal(switchResponse.status, 201);
  const switched = await switchResponse.json();
  assert.equal(switched.success, true);
  assert.equal(switched.payment.provider, 'cashfree');
  assert.ok(switched.payment.paymentSessionId.startsWith('session_sim_'));

  const switchedTeam = await db.getTeamForUser(captain.user.id, captainEmail);
  assert.equal(switchedTeam.payments.length, 2);
  assert.ok(switchedTeam.payments.some((attempt) => attempt.provider === 'razorpay'));
  assert.ok(switchedTeam.payments.some((attempt) => attempt.provider === 'cashfree'));

  await db.updateConfig('2026', { public_checkout_enabled: false, enabled_payment_gateways: ['razorpay', 'cashfree'] });
});

test('Onboarder: dashboard portal setting permits spot checkout without the legacy environment flag', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const captainEmail = `portal_walkin_${suffix}@example.com`;
  const captain = await db.signUpUser({ email: captainEmail, password: 'captainPassword123', fullName: 'Portal Walk-in Captain', consents: requiredConsents, role: 'captain', spotRegistrationAuthorized: true });
  await db.updateConfig('2026', { status: 'REGISTRATION_CLOSED', spot_registration_enabled: true, spot_registration_surcharge: 0, spot_registration_payment_mode: 'both', public_checkout_enabled: true, enabled_payment_gateways: ['razorpay'] });

  const response = await app.request('/api/squad/spot-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${captain.session.access_token}` },
    body: JSON.stringify({
      plan: 'team_pass_meals', expectedPrice: 1199,
      teamName: `Portal Walk-in Squad ${suffix}`, problemStatementTitle: 'Verify dashboard-controlled portal checkout', solutionMedium: 'software', captainConsent: true, consents: requiredConsents, preferredProvider: 'razorpay',
      participants: [{ name: 'Portal Walk-in Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
    }),
  }, mockEnv);

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.payment.provider, 'razorpay');
  assert.equal(body.payment.fee, 1199);
  assert.equal(body.payment.plan.id, 'team_pass_meals');
});

test('Admin-assisted spot registration validates and collects the configured plan price', async () => {
  const db = new DatabaseService(mockEnv);
  const admin = await db.signUpUser({
    email: `spot-admin-${crypto.randomUUID()}@example.test`, password: 'adminPassword123',
    fullName: 'Desk Admin', consents: requiredConsents, role: 'admin',
  });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.session.access_token}` };
  const captainEmail = `spot-squad-${crypto.randomUUID()}@example.test`;
  const previous = { ...mockStorage.config };
  try {
    const save = (updates) => app.request('/api/admin/config', { method: 'PATCH', headers, body: JSON.stringify(updates) }, mockEnv);
    assert.equal((await save({ spot_registration_surcharge: -1 })).status, 400);
    assert.equal((await save({ spot_team_pass_meals_surcharge: 2.5 })).status, 400);
    assert.equal((await save({ spot_registration_surcharge_mode: 'invalid' })).status, 400);
    const saved = await save({
      spot_registration_enabled: true, spot_registration_payment_mode: 'cash',
      spot_registration_surcharge_mode: 'per_plan', spot_team_pass_surcharge: 349, spot_team_pass_meals_surcharge: 449,
    });
    assert.equal(saved.status, 200, await saved.clone().text());
    const config = await app.request('/api/onboarder/config', { headers }, mockEnv);
    assert.deepEqual((await config.json()).spotRegistration.plans.map(plan => plan.price), [848, 1648]);
    const register = (expectedPrice) => app.request('/api/onboarder/squads/register', {
      method: 'POST', headers,
      body: JSON.stringify({
        plan: 'team_pass_meals', expectedPrice, teamName: `Walk-in Meals ${Date.now()}`,
        problemStatementTitle: 'Provide affordable meals at the venue', solutionMedium: 'software',
        captainConsent: true, adminConsentAttestation: true, consents: requiredConsents,
        preferredProvider: 'cash_on_site', collectionMethod: 'upi', collectionReference: 'UPIDESPOT123',
        participants: [{ name: 'Meals Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
      }),
    }, mockEnv);
    assert.equal((await register(1199)).status, 409);
    const response = await register(1648);
    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.status, 'confirmed');
    assert.equal(result.payment.fee, 1648);
    const team = await db.getTeamById(result.teamId);
    assert.equal(team.registration_plan, 'team_pass_meals');
    assert.equal(team.spot_team_pass_meals_price, 1648);
    assert.equal((await save({ spot_registration_surcharge_mode: 'shared', spot_registration_surcharge: 0 })).status, 200);
    const payment = await db.getPayment(result.payment.orderId);
    assert.equal(payment.spot_registration_surcharge, 449);
  } finally {
    Object.assign(mockStorage.config, previous);
  }
});

test('Helpdesk can register an on-site squad with recorded captain consent', async () => {
  const db = new DatabaseService(mockEnv);
  const helpdesk = await db.signUpUser({
    email: `spot-helpdesk-${crypto.randomUUID()}@example.test`, password: 'helpdeskPassword123',
    fullName: 'Helpdesk Staff', consents: requiredConsents, role: 'helpdesk',
  });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${helpdesk.session.access_token}` };
  const captainEmail = `spot-captain-${crypto.randomUUID()}@example.test`;
  const previous = { ...mockStorage.config };
  try {
    Object.assign(mockStorage.config, {
      status: 'REGISTRATION_CLOSED', spot_registration_enabled: true,
      spot_registration_payment_mode: 'cash', spot_registration_surcharge_mode: 'shared',
      spot_registration_surcharge: 0, spot_team_pass_surcharge: 0, spot_team_pass_meals_surcharge: 0,
      public_checkout_enabled: false, enabled_payment_gateways: [], min_team_size: 1, max_team_size: 5,
    });
    const response = await app.request('/api/onboarder/squads/register', {
      method: 'POST', headers,
      body: JSON.stringify({
        plan: 'team_pass', expectedPrice: 499, teamName: `Helpdesk Walk-in ${Date.now()}`,
        problemStatementTitle: 'Improve access to local services', solutionMedium: 'software',
        captainConsent: true, adminConsentAttestation: true, consents: requiredConsents,
        preferredProvider: 'cash_on_site', collectionMethod: 'cash',
        participants: [{ name: 'Walk-in Captain', email: captainEmail, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
      }),
    }, mockEnv);
    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.status, 'confirmed');
    assert.equal((await db.getTeamById(result.teamId)).registration_plan, 'team_pass');
  } finally {
    Object.assign(mockStorage.config, previous);
  }
});

test('Helpdesk can support a regular registration using the standard plan price', async () => {
  const db = new DatabaseService(mockEnv);
  const helpdesk = await db.signUpUser({
    email: `regular-helpdesk-${crypto.randomUUID()}@example.test`, password: 'helpdeskPassword123',
    fullName: 'Helpdesk Staff', consents: requiredConsents, role: 'helpdesk',
  });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${helpdesk.session.access_token}` };
  const previous = { ...mockStorage.config };
  try {
    Object.assign(mockStorage.config, {
      status: 'REGISTRATION_OPEN', spot_registration_enabled: true,
      spot_registration_payment_mode: 'cash', spot_registration_surcharge_mode: 'shared',
      spot_registration_surcharge: 299, public_checkout_enabled: true, enabled_payment_gateways: ['razorpay'],
      min_team_size: 1, max_team_size: 5,
    });
    const response = await app.request('/api/onboarder/squads/register', {
      method: 'POST', headers,
      body: JSON.stringify({
        registrationMode: 'regular', plan: 'team_pass', expectedPrice: 499,
        teamName: `Regular Helpdesk ${Date.now()}`, problemStatementTitle: 'Support regular registration',
        solutionMedium: 'software', captainConsent: true, adminConsentAttestation: true,
        consents: requiredConsents, preferredProvider: 'cash_on_site', collectionMethod: 'cash',
        participants: [{ name: 'Regular Captain', email: `regular-${crypto.randomUUID()}@example.test`, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduationYear: 2026, isCaptain: true }],
      }),
    }, mockEnv);
    assert.equal(response.status, 201, await response.clone().text());
    const result = await response.json();
    assert.equal(result.payment.fee, 499);
    assert.equal((await db.getTeamById(result.teamId)).registration_plan, 'team_pass');
  } finally {
    Object.assign(mockStorage.config, previous);
  }
});

test('Onboarder: participant cannot use staff-only spot registration', async () => {
  const db = new DatabaseService(mockEnv);
  const participant = await db.signUpUser({
    email: `spot_builder_${Date.now()}@example.com`, password: 'builderPassword123', fullName: 'Builder', consents: requiredConsents, role: 'participant',
  });
  const response = await app.request('/api/onboarder/config', {
    headers: { Authorization: `Bearer ${participant.session.access_token}` },
  }, mockEnv);
  assert.equal(response.status, 403);
});

test('Visitor ledger: onboarder and admin see separate cash and UPI totals', async () => {
  const db = new DatabaseService(mockEnv);
  const onboarder = await db.signUpUser({
    email: `visitor_desk_${Date.now()}@example.com`, password: 'onboarderPassword123', fullName: 'Visitor Desk', consents: requiredConsents, role: 'onboarder',
  });
  await db.updateConfig('2026', { visitor_payment_required: true, visitor_fee: 100, visitor_payment_mode: 'both' });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${onboarder.session.access_token}` };

  for (const [fullName, paymentMethod, paymentReference] of [['Cash Visitor', 'cash', ''], ['UPI Visitor', 'upi', '123456789012']]) {
    const response = await app.request('/api/onboarder/visitors', { method: 'POST', headers, body: JSON.stringify({ fullName, paymentMethod, paymentReference }) }, mockEnv);
    assert.equal(response.status, 201);
  }

  const onboarderResponse = await app.request('/api/onboarder/visitors', { headers: { Authorization: headers.Authorization } }, mockEnv);
  const onboarderBody = await onboarderResponse.json();
  assert.equal(onboarderResponse.status, 200);
  assert.equal(onboarderBody.summary.cashAmount, 100);
  assert.equal(onboarderBody.summary.upiAmount, 100);
  assert.equal(onboarderBody.summary.totalCollected, 200);

  const adminResponse = await app.request('/api/admin/visitors', { headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` } }, mockEnv);
  const adminBody = await adminResponse.json();
  assert.equal(adminResponse.status, 200);
  assert.ok(adminBody.summary.totalCollected >= 200);
});

test('Visitor registration: dashboard closure blocks onboarder admissions', async () => {
  const db = new DatabaseService(mockEnv);
  const onboarder = await db.signUpUser({
    email: `visitor_closed_${Date.now()}@example.com`, password: 'onboarderPassword123', fullName: 'Closed Visitor Desk', consents: requiredConsents, role: 'onboarder',
  });
  await db.updateConfig('2026', { visitor_registration_enabled: false });

  try {
    const response = await app.request('/api/onboarder/visitors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${onboarder.session.access_token}` },
      body: JSON.stringify({ fullName: 'Closed Admission Visitor' }), consents: requiredConsents,
    }, mockEnv);
    assert.equal(response.status, 403);
    const body = await response.json();
    assert.equal(body.error, 'Visitor registration is currently closed.');
  } finally {
    await db.updateConfig('2026', { visitor_registration_enabled: true });
  }
});

test('Volunteer: can verify a visitor admission without visitor desk access', async () => {
  const db = new DatabaseService(mockEnv);
  await db.updateConfig('2026', { visitor_registration_enabled: true, visitor_payment_required: false });
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const onboarder = await db.signUpUser({
    email: `visitor_onboarder_${suffix}@example.com`, password: 'onboarderPassword123', fullName: 'Visitor Onboarder', consents: requiredConsents, role: 'onboarder',
  });
  const volunteer = await db.signUpUser({
    email: `visitor_volunteer_${suffix}@example.com`, password: 'volunteerPassword123', fullName: 'Visitor Volunteer', consents: requiredConsents, role: 'volunteer',
  });
  const registration = await app.request('/api/onboarder/visitors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${onboarder.session.access_token}` },
    body: JSON.stringify({ fullName: 'Verified Visitor' }), consents: requiredConsents,
  }, mockEnv);
  assert.equal(registration.status, 201);
  const registeredVisitor = await registration.json();

  const verification = await app.request(`/api/volunteer/visitors/${registeredVisitor.visitor.public_id}/verify`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${volunteer.session.access_token}` },
  }, mockEnv);
  assert.equal(verification.status, 200);
  const verified = await verification.json();
  assert.equal(verified.success, true);
  assert.equal(verified.alreadyVerified, false);
  assert.equal(verified.visitor.public_id, registeredVisitor.visitor.public_id);
  assert.ok(verified.visitor.verified_at);

  const repeated = await app.request(`/api/volunteer/visitors/${registeredVisitor.visitor.public_id}/verify`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${volunteer.session.access_token}` },
  }, mockEnv);
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).alreadyVerified, true);
});

test('Coordinator: sees only assigned work and can report incidents', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const coordinator = await db.signUpUser({ email: `coordinator_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'Venue Coordinator', consents: requiredConsents, role: 'coordinator' });
  const anotherCoordinator = await db.signUpUser({ email: `coordinator_other_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'Other Coordinator', consents: requiredConsents, role: 'coordinator' });
  const assignment = await db.createCoordinatorAssignment({ editionSlug: '2026', coordinatorId: coordinator.user.id, assignmentType: 'zone', zone: 'Registration desk', instructions: 'Keep the registration queue moving.', createdBy: coordinator.user.id });
  await db.createCoordinatorAssignment({ editionSlug: '2026', coordinatorId: anotherCoordinator.user.id, assignmentType: 'resources', zone: 'Stage', instructions: 'Check projector availability.', createdBy: anotherCoordinator.user.id });

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${coordinator.session.access_token}` };
  const overview = await app.request('/api/coordinator/overview', { headers }, mockEnv);
  assert.equal(overview.status, 200);
  const overviewBody = await overview.json();
  assert.equal(typeof overviewBody.counts.squads, 'number');
  const assignments = await app.request('/api/coordinator/assignments', { headers }, mockEnv);
  assert.equal(assignments.status, 200);
  const assignmentsBody = await assignments.json();
  assert.equal(assignmentsBody.assignments.length, 1);
  assert.equal(assignmentsBody.assignments[0].id, assignment.id);

  const update = await app.request(`/api/coordinator/assignments/${assignment.id}`, { method: 'PATCH', headers, body: JSON.stringify({ status: 'in_progress' }) }, mockEnv);
  assert.equal(update.status, 200);
  const incident = await app.request('/api/coordinator/incidents', { method: 'POST', headers, body: JSON.stringify({ title: 'Power issue', description: 'Extension board needs replacement.', zone: 'Registration desk', severity: 'high' }) }, mockEnv);
  assert.equal(incident.status, 201);
});

test('Coordinator workstreams restrict operations and permit content publication', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const contentCoordinator = await db.signUpUser({ email: `content_coord_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'Content Coordinator', consents: requiredConsents, role: 'coordinator' });
  await db.setCoordinatorCapabilities(contentCoordinator.user.id, { canManageOperations: false, canManageContent: true });
  const coordinatorHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${contentCoordinator.session.access_token}` };

  const capabilities = await app.request('/api/coordinator/capabilities', { headers: coordinatorHeaders }, mockEnv);
  assert.equal(capabilities.status, 200);
  assert.deepEqual((await capabilities.json()).capabilities, { canManageOperations: false, canManageContent: true });
  const overview = await app.request('/api/coordinator/overview', { headers: coordinatorHeaders }, mockEnv);
  assert.equal(overview.status, 403);
  const content = await app.request('/api/coordinator/content/announcements', { headers: coordinatorHeaders }, mockEnv);
  assert.equal(content.status, 200);
  const contentBody = await content.json();
  assert.ok(contentBody.items.length > 0);

  const publication = await app.request(`/api/coordinator/content/announcements/${contentBody.items[0].id}`, { method: 'PATCH', headers: coordinatorHeaders, body: JSON.stringify({ isActive: false }) }, mockEnv);
  assert.equal(publication.status, 200);
  assert.equal((await publication.json()).item.is_active, false);

  const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` };
  const assignment = await app.request('/api/admin/coordinator-assignments', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ assignmentType: 'zone', coordinatorId: contentCoordinator.user.id, instructions: 'This must not be assigned.' }) }, mockEnv);
  assert.equal(assignment.status, 400);
});

test('Admin: can reassign and unassign coordinator tasks', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const first = await db.signUpUser({ email: `admin_coord_a_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'First Coordinator', consents: requiredConsents, role: 'coordinator' });
  const second = await db.signUpUser({ email: `admin_coord_b_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'Second Coordinator', consents: requiredConsents, role: 'coordinator' });
  const assignment = await db.createCoordinatorAssignment({ editionSlug: '2026', coordinatorId: first.user.id, assignmentType: 'shift', zone: 'Main hall', instructions: 'Cover the opening shift.', createdBy: first.user.id });
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` };

  const reassigned = await app.request(`/api/admin/coordinator-assignments/${assignment.id}`, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ coordinatorId: second.user.id }) }, mockEnv);
  assert.equal(reassigned.status, 200);
  const reassignedBody = await reassigned.json();
  assert.equal(reassignedBody.assignment.coordinator_id, second.user.id);
  assert.equal(reassignedBody.assignment.status, 'assigned');

  const removed = await app.request(`/api/admin/coordinator-assignments/${assignment.id}`, { method: 'DELETE', headers: adminHeaders }, mockEnv);
  assert.equal(removed.status, 200);
});

test('Admin: can create an unassigned coordinator task before assigning it', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const coordinator = await db.signUpUser({ email: `admin_queue_coord_${suffix}@example.com`, password: 'coordinatorPassword123', fullName: 'Queue Coordinator', consents: requiredConsents, role: 'coordinator' });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` };
  const created = await app.request('/api/admin/coordinator-assignments', { method: 'POST', headers, body: JSON.stringify({ assignmentType: 'resources', zone: 'Main hall', instructions: 'Prepare spare extension boards.' }) }, mockEnv);
  assert.equal(created.status, 201);
  const createdBody = await created.json();
  assert.equal(createdBody.assignment.coordinator_id, null);
  assert.equal(createdBody.assignment.status, 'unassigned');

  const assigned = await app.request(`/api/admin/coordinator-assignments/${createdBody.assignment.id}`, { method: 'PATCH', headers, body: JSON.stringify({ coordinatorId: coordinator.user.id }) }, mockEnv);
  assert.equal(assigned.status, 200);
  const returnedToQueue = await app.request(`/api/admin/coordinator-assignments/${createdBody.assignment.id}`, { method: 'PATCH', headers, body: JSON.stringify({ coordinatorId: '' }) }, mockEnv);
  assert.equal(returnedToQueue.status, 200);
  const queuedBody = await returnedToQueue.json();
  assert.equal(queuedBody.assignment.coordinator_id, null);
  assert.equal(queuedBody.assignment.status, 'unassigned');
});

test('Judge: scoring is blocked until FINAL_JURY and a jury assignment exist', async () => {
  const email = `evaluator_${Date.now()}@example.com`;
  // Staff accounts are provisioned through the privileged service, never the
  // public registration route.
  const db = new DatabaseService(mockEnv);
  const provisioned = await db.signUpUser({
    email,
    password: 'judgePassword123',
    fullName: 'Dr. Jane Judge', consents: requiredConsents,
    role: 'judge',
  });
  const { session } = provisioned;

  // Can view teams list
  const resTeams = await app.request(
    '/api/judge/teams',
    { headers: { Authorization: `Bearer ${session.access_token}` } },
    mockEnv
  );
  assert.equal(resTeams.status, 200);
  const teamsData = await resTeams.json();
  assert.equal(teamsData.success, true);

  // Can submit scorecard
  const fakeTeamId = 'a0000000-0000-0000-0000-000000000001';
  const resEval = await app.request(
    '/api/judge/evaluate',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        roundId: (await db.juryWorkflow().state('2026')).rounds.find(r => r.kind === 'floor').id,
        teamId: fakeTeamId,
        scoreInnovation: 24,
        scoreFeasibility: 22,
        scoreImpact: 23,
        scorePresentation: 25,
        privateFeedback: 'Exceptional prototype and clean architecture.',
      }),
    },
    mockEnv
  );

  assert.equal(resEval.status, 403);
  const evalData = await resEval.json();
  assert.equal(evalData.success, false);
  assert.match(evalData.error, /FINAL_JURY/);
});

test('Admin: Can list all registered user profiles and update roles', async () => {
  const adminHeaders = { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` };

  const resUsers = await app.request('/api/admin/users', { headers: adminHeaders }, mockEnv);
  assert.equal(resUsers.status, 200);
  const usersData = await resUsers.json();
  assert.equal(usersData.success, true);
  assert.ok(usersData.users.length > 0);

  const targetUser = usersData.users[0];
  const resRole = await app.request(
    `/api/admin/users/${targetUser.id}/role`,
    {
      method: 'PATCH',
      headers: {
        ...adminHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'mentor' }),
    },
    mockEnv
  );

  assert.equal(resRole.status, 200);
  const roleData = await resRole.json();
  assert.equal(roleData.success, true);
  assert.equal(roleData.user.role, 'mentor');
});

test('Admin: registration detail shows staff assignments and submitted jury scorecards', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const mentor = await db.signUpUser({ email: `mentor_${suffix}@example.com`, password: 'mentorPassword123', fullName: 'Mentor Visible', consents: requiredConsents, role: 'mentor' });
  const judge = await db.signUpUser({ email: `judge_${suffix}@example.com`, password: 'judgePassword123', fullName: 'Judge Visible', consents: requiredConsents, role: 'judge' });
  const team = await db.createTeamAtomic({
    editionSlug: '2026', teamName: `Visible Assignments ${suffix}`, problemStatement: 'Make assignments auditable', solutionMedium: 'software',
    captainName: 'Visible Captain', captainEmail: `captain_${suffix}@example.com`, captainPhone: '9876543210', captainConsent: true, consents: requiredConsents,
    participants: [{ name: 'Visible Captain', email: `captain_${suffix}@example.com`, phone: '9876543210', college: 'Vayuthon Institute', degree: 'B.Tech', graduation_year: 2026, is_captain: true }],
    fee: 0, orderId: null, provider: 'mock',
  });

  await db.assignStaffToTeam(team.team_id, mentor.user.id, 'mentor', mentor.user.id);
  await db.assignStaffToTeam(team.team_id, judge.user.id, 'jury', judge.user.id);
  await db.updateConfig('2026', { status: 'FINAL_JURY' });
  const round = await seedRoundFixture(db,{ kind:'final',teamIds:[team.team_id],judgeIds:[judge.user.id] });
  await db.submitEvaluation(judge.user.id, '2026', {
    roundId: round.id,
    teamId: team.team_id,
    scoreInnovation: 24,
    scoreFeasibility: 23,
    scoreImpact: 22,
    scorePresentation: 25,
    status: 'submitted',
    feedbackStrengths: 'Excellent system architecture and telemetry',
    feedbackImprovements: 'Needs additional integration testing',
    feedbackNextSteps: 'Deploy to staging cluster',
  });

  const response = await app.request('/api/admin/registrations', { headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` } }, mockEnv);
  assert.equal(response.status, 200);
  const body = await response.json();
  const visibleTeam = body.teams.find((item) => item.id === team.team_id);
  assert.ok(visibleTeam);
  assert.equal(visibleTeam.assignments.length, 2);
  assert.ok(visibleTeam.assignments.some((assignment) => assignment.assignmentType === 'mentor' && assignment.staff.email === mentor.user.email));
  assert.ok(visibleTeam.assignments.some((assignment) => assignment.assignmentType === 'jury' && assignment.staff.email === judge.user.email));
  assert.equal(visibleTeam.evaluations.length, 1);
  assert.equal(visibleTeam.evaluations[0].status, 'submitted');
  assert.equal(Number(visibleTeam.evaluations[0].totalScore), 94);
});

test('Squad Roster: Team captain can edit any member, non-captain can only edit self', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const capEmail = `captain_${suffix}@example.com`;
  const member1Email = `member1_${suffix}@example.com`;
  const member2Email = `member2_${suffix}@example.com`;

  // Register Captain & Member Accounts
  const capUser = await db.signUpUser({ email: capEmail, password: 'password123', fullName: 'Squad Captain', consents: requiredConsents, role: 'captain' });
  const member1User = await db.signUpUser({ email: member1Email, password: 'password123', fullName: 'Teammate One', consents: requiredConsents, role: 'participant' });
  const member2User = await db.signUpUser({ email: member2Email, password: 'password123', fullName: 'Teammate Two', consents: requiredConsents, role: 'participant' });

  // Create squad with captain and 2 teammates
  const createdTeam = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Editing Test Squad ${suffix}`,
    problemStatement: 'Role based roster updates',
    solutionMedium: 'software',
    captainName: 'Squad Captain',
    captainEmail: capEmail,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    participants: [
      { name: 'Squad Captain', email: capEmail, phone: '9876543210', college: 'CIT', degree: 'B.Tech', graduation_year: 2026, is_captain: true },
      { name: 'Teammate One', email: member1Email, phone: '9876543211', college: 'CIT', degree: 'B.Tech', graduation_year: 2026, is_captain: false },
      { name: 'Teammate Two', email: member2Email, phone: '9876543212', college: 'CIT', degree: 'B.Tech', graduation_year: 2026, is_captain: false },
    ],
    fee: 0,
    orderId: null,
    provider: 'mock',
  });

  const fullTeam = await db.getTeamForUser(capUser.user.id, capEmail);
  const member1Part = fullTeam.participants.find((p) => p.email === member1Email);
  const member2Part = fullTeam.participants.find((p) => p.email === member2Email);

  // 1. Captain edits Teammate One's details -> 200 OK
  const capEditRes = await app.request(`/api/squad/participants/${member1Part.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${capUser.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Teammate One (Captain Edited)', college: 'CIT Robotics' }),
  }, mockEnv);
  assert.equal(capEditRes.status, 200);
  const capEditBody = await capEditRes.json();
  assert.equal(capEditBody.success, true);
  assert.equal(capEditBody.participant.name, 'Teammate One (Captain Edited)');

  // 2. Teammate Two edits SELF (their own record) -> 200 OK
  const selfEditRes = await app.request(`/api/squad/participants/${member2Part.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${member2User.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Teammate Two (Self Edited)', college: 'CIT AI' }),
  }, mockEnv);
  assert.equal(selfEditRes.status, 200);
  const selfEditBody = await selfEditRes.json();
  assert.equal(selfEditBody.success, true);
  assert.equal(selfEditBody.participant.name, 'Teammate Two (Self Edited)');

  // 3. Teammate Two attempts to edit Teammate One -> 403 Forbidden
  const forbiddenEditRes = await app.request(`/api/squad/participants/${member1Part.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${member2User.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Malicious Change' }),
  }, mockEnv);
  assert.equal(forbiddenEditRes.status, 403);
  const forbiddenBody = await forbiddenEditRes.json();
  assert.equal(forbiddenBody.success, false);
  assert.match(forbiddenBody.error, /Teammates can only edit their own participant details/);

  const saveTeamEditSetting = (enabled, deadline) => app.request('/api/admin/config', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ team_edits_enabled: enabled, team_edits_close_at: deadline }),
  }, mockEnv);

  assert.equal((await saveTeamEditSetting('false')).status, 400);
  try {
    const scheduled = await saveTeamEditSetting(true, '2099-12-01T18:00');
    assert.equal(scheduled.status, 200);
    assert.equal((await scheduled.json()).config.team_edits_close_at, '2099-12-01T12:30:00.000Z');
    const headers = { Authorization: `Bearer ${capUser.session.access_token}`, 'Content-Type': 'application/json' };
    const getRoster = () => app.request('/api/squad/team', { headers }, mockEnv);
    assert.equal((await (await getRoster()).json()).team.teamEditsEnabled, true);

    for (const [enabled, deadline] of [[false, '2099-12-01T18:00'], [true, '2000-12-01T18:00']]) {
      assert.equal((await saveTeamEditSetting(enabled, deadline)).status, 200);
      assert.equal((await (await getRoster()).json()).team.teamEditsEnabled, false);
      for (const [path, method] of [['/api/squad/participants', 'POST'], [`/api/squad/participants/${member1Part.id}`, 'PATCH']]) {
        const response = await app.request(path, { method, headers, body: JSON.stringify({ name: 'Locked Edit' }) }, mockEnv);
        assert.equal(response.status, 403);
        assert.equal((await response.json()).error, 'Team edits are closed.');
      }
    }
    assert.equal((await saveTeamEditSetting(true, null)).status, 200);
    assert.equal((await (await getRoster()).json()).team.teamEditsEnabled, true);
  } finally {
    assert.equal((await saveTeamEditSetting(true, null)).status, 200);
  }
});

test('Auth: Profile workspace updates and retrieves profession, college, degree, and affiliation fields', async () => {
  const email = `profile_affiliation_${Date.now()}@example.com`;
  const regRes = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'ProfilePassword123!',
      fullName: 'Builder Affiliation Test',
      phone: '9876543210',
      consents: requiredConsents,
    }),
  }, mockEnv);
  assert.equal(regRes.status, 201);
  const { session } = await regRes.json();
  const token = session.access_token;

  // 1. Initial GET /api/auth/me defaults participantStatus to student
  const initialMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(initialMe.status, 200);
  const initialData = await initialMe.json();
  assert.equal(initialData.user.participantStatus, 'student');

  // 2. PATCH /api/auth/profile with student academic affiliation
  const patchStudent = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participantStatus: 'student',
      college: 'Chalapathi Institute of Technology (CIT)',
      degree: 'B.Tech CSE',
      graduationYear: 2026,
    }),
  }, mockEnv);
  assert.equal(patchStudent.status, 200);

  // 3. GET /api/auth/me confirms saved student fields
  const studentMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(studentMe.status, 200);
  const studentData = await studentMe.json();
  assert.equal(studentData.user.participantStatus, 'student');
  assert.equal(studentData.user.college, 'Chalapathi Institute of Technology (CIT)');
  assert.equal(studentData.user.degree, 'B.Tech CSE');
  assert.equal(studentData.user.graduationYear, 2026);

  // 4. PATCH /api/auth/profile with working professional affiliation
  const patchProf = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participantStatus: 'professional',
      organization: 'Tech Innovations Corp',
      jobRole: 'Lead Architect',
    }),
  }, mockEnv);
  assert.equal(patchProf.status, 200);

  // 5. GET /api/auth/me confirms saved professional fields
  const profMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(profMe.status, 200);
  const profData = await profMe.json();
  assert.equal(profData.user.participantStatus, 'professional');
  assert.equal(profData.user.organization, 'Tech Innovations Corp');
  assert.equal(profData.user.jobRole, 'Lead Architect');
});

test('Auth: profile completion gate accepts participant-backed phone and returns role fields consistently', async () => {
  const email = `profile_completion_${Date.now()}@example.com`;
  const regRes = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'ProfilePassword123!',
      fullName: 'Completion Gate Builder',
      phone: '9876543210',
      consents: requiredConsents,
    }),
  }, mockEnv);
  assert.equal(regRes.status, 201);
  const { session } = await regRes.json();
  const token = session.access_token;
  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Completion Gate Squad ${Date.now()}`,
    problemStatement: 'Reliable profile completion',
    solutionMedium: 'software',
    captainName: 'Completion Gate Builder',
    captainEmail: email,
    captainPhone: '9876543211',
    captainConsent: true,
    fee: 0,
    orderId: null,
    provider: 'razorpay',
    participants: [{
      name: 'Completion Gate Builder', email, phone: '9876543211',
      participant_status: 'student', college: 'Chalapathi Institute of Technology',
      degree: 'B.Tech CSE', graduation_year: 2027, organization: '', job_role: '', is_captain: true,
    }],
  });
  const me = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(me.status, 200);
  const { user } = await me.json();
  assert.equal(user.profileComplete, true);
  assert.equal(user.phone, '9876543211');
  assert.equal(user.jobRole, '');
});

test('Public signup defaults role to captain when omitted and omits organization', async () => {
  const email = `squadsync.${Date.now()}@example.com`;
  const regRes = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'TestPassword123!',
      fullName: 'Squad Sync Builder',
      phone: '9876543219',
      organization: 'Untrusted Free Typed String',
      consents: requiredConsents,
    }),
  }, mockEnv);
  assert.equal(regRes.status, 201);
  const { session, user } = await regRes.json();
  assert.equal(user.role, 'captain');
  const token = session.access_token;

  const initialMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(initialMe.status, 200);
  const initialJson = await initialMe.json();
  assert.equal(initialJson.user.organization, '');

  const db = new DatabaseService(mockEnv);
  await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `Sync Squad ${Date.now()}`,
    problemStatement: 'Autonomous fleet telemetry',
    solutionMedium: 'hybrid',
    captainName: 'Squad Sync Builder',
    captainEmail: email,
    captainPhone: '9876543219',
    captainConsent: true,
    fee: 0,
    orderId: null,
    provider: 'razorpay',
    participants: [
      {
        name: 'Squad Sync Builder',
        email,
        phone: '9876543219',
        participant_status: 'student',
        college: 'Chalapathi Institute of Technology (CIT)',
        degree: 'B.Tech ECE',
        graduation_year: 2027,
        organization: '',
        job_role: '',
        is_captain: true,
      },
    ],
  });

  const syncedMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(syncedMe.status, 200);
  const syncedJson = await syncedMe.json();
  assert.equal(syncedJson.user.participantStatus, 'student');
  assert.equal(syncedJson.user.college, 'Chalapathi Institute of Technology (CIT)');
  assert.equal(syncedJson.user.organization, 'Chalapathi Institute of Technology (CIT)');

  const teamRes = await app.request('/api/squad/team', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(teamRes.status, 200);
  const teamJson = await teamRes.json();
  const participant = teamJson.team.participants.find((p) => p.email === email);
  assert.ok(participant);

  const patchMemberRes = await app.request(`/api/squad/participants/${participant.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participantStatus: 'professional',
      organization: 'DroneWorks Systems',
      jobRole: 'Lead Engineer',
    }),
  }, mockEnv);
  assert.equal(patchMemberRes.status, 200);

  const updatedMe = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(updatedMe.status, 200);
  const updatedJson = await updatedMe.json();
  assert.equal(updatedJson.user.participantStatus, 'professional');
  assert.equal(updatedJson.user.organization, 'DroneWorks Systems');
  assert.equal(updatedJson.user.jobRole, 'Lead Engineer');
});

test('Admin can provision accounts for all existing roles while public signup remains restricted to captain or participant', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  for (const [index, role] of ['super_admin', 'admin', 'judge', 'mentor', 'volunteer', 'onboarder', 'coordinator', 'ambassador', 'captain', 'participant'].entries()) {
    const email = `admin_created_${role}_${Date.now()}@example.com`;
    const res = await app.request('/api/admin/staff', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        fullName: `Role ${role}`,
        email,
        phone: `9000001${String(index).padStart(3, '0')}`,
        password: 'TempPassword123!',
        role,
      }),
    }, mockEnv);
    assert.equal(res.status, 201, `Admin should be able to create ${role} account`);
    const payload = await res.json();
    assert.equal(payload.user.role, role);
  }

  // Public registration accepts ambassador in RegisterUserInputSchema and safely downgrades to participant
  const ambEmail = `public_amb_${Date.now()}@example.com`;
  const ambRes = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: ambEmail,
      password: 'TempPassword123!',
      fullName: 'Public Amb',
      phone: '9876543210',
      role: 'ambassador',
      consents: requiredConsents,
    }),
  }, mockEnv);
  assert.equal(ambRes.status, 201);
  const ambJson = await ambRes.json();
  assert.equal(ambJson.user.role, 'participant');

  // Public registration must NEVER grant super_admin
  const saPublicRes = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `public_sa_${Date.now()}@example.com`,
      password: 'TempPassword123!',
      fullName: 'Public SA Attempt',
      phone: '9876543210',
      role: 'super_admin',
      consents: requiredConsents,
    }),
  }, mockEnv);
  assert.equal(saPublicRes.status, 201);
  const saPublicJson = await saPublicRes.json();
  assert.equal(saPublicJson.user.role, 'participant');
});

test('Super Admin has full Users access while regular Admin gets 403 on Users endpoints and keeps other admin endpoints', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const adminSignup = await db.signUpUser({
    email: `regular_admin_${suffix}@example.com`,
    password: 'AdminPassword123!',
    fullName: 'Regular Admin',
    role: 'admin',
    consents: requiredConsents,
  });
  const superAdminSignup = await db.signUpUser({
    email: `super_admin_${suffix}@example.com`,
    password: 'SuperAdminPassword123!',
    fullName: 'Super Admin',
    role: 'super_admin',
    consents: requiredConsents,
  });
  const targetSignup = await db.signUpUser({
    email: `target_user_${suffix}@example.com`,
    password: 'TargetPassword123!',
    fullName: 'Target User',
    role: 'participant',
    consents: requiredConsents,
  });

  const adminToken = adminSignup.token || `mock-jwt-${adminSignup.user.id}`;
  const superAdminToken = superAdminSignup.token || `mock-jwt-${superAdminSignup.user.id}`;

  // Regular admin is blocked from Users endpoints
  const adminListUsersRes = await app.request('/api/admin/users', {
    headers: { Authorization: `Bearer ${adminToken}` },
  }, mockEnv);
  assert.equal(adminListUsersRes.status, 403);

  const adminPatchRoleRes = await app.request(`/api/admin/users/${targetSignup.user.id}/role`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'mentor' }),
  }, mockEnv);
  assert.equal(adminPatchRoleRes.status, 403);

  const adminCreateStaffRes = await app.request('/api/admin/staff', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Blocked Staff',
      email: `blocked_staff_${suffix}@example.com`,
      password: 'StaffPassword123!',
      role: 'mentor',
    }),
  }, mockEnv);
  assert.equal(adminCreateStaffRes.status, 403);

  // Regular admin still keeps non-Users admin and staff capabilities
  for (const endpoint of ['/api/admin/registrations', '/api/admin/visitors', '/api/judge/teams', '/api/mentor/teams', '/api/volunteer/roster', '/api/coordinator/capabilities']) {
    const res = await app.request(endpoint, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }, mockEnv);
    assert.equal(res.status, 200, `Regular admin should retain access to ${endpoint}`);
  }

  // Super Admin has full access to Users endpoints and other admin endpoints
  const saListUsersRes = await app.request('/api/admin/users', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  }, mockEnv);
  assert.equal(saListUsersRes.status, 200);
  const saListUsersJson = await saListUsersRes.json();
  assert.equal(saListUsersJson.success, true);

  const saPatchRoleRes = await app.request(`/api/admin/users/${targetSignup.user.id}/role`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'admin' }),
  }, mockEnv);
  assert.equal(saPatchRoleRes.status, 200);
  const saPatchJson = await saPatchRoleRes.json();
  assert.equal(saPatchJson.user.role, 'admin');

  const saCreateStaffRes = await app.request('/api/admin/staff', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'SA Created Admin',
      email: `sa_created_admin_${suffix}@example.com`,
      phone: '9000001999',
      password: 'StaffPassword123!',
      role: 'super_admin',
    }),
  }, mockEnv);
  assert.equal(saCreateStaffRes.status, 201);
  const saCreateJson = await saCreateStaffRes.json();
  assert.equal(saCreateJson.user.role, 'super_admin');

  const saRegistrationsRes = await app.request('/api/admin/registrations', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  }, mockEnv);
  assert.equal(saRegistrationsRes.status, 200);
});

test('Role-tailored profiles: non-builder roles do not default to student, support role fields & bio, and guard judge domains vs mentor domains', async () => {
  const db = new DatabaseService(mockEnv);
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const adminAcct = await db.signUpUser({
    email: `profile_admin_${suffix}@example.com`,
    password: 'AdminPassword123!',
    fullName: 'Profile Admin',
    role: 'admin',
    consents: requiredConsents,
  });
  const mentorAcct = await db.signUpUser({
    email: `profile_mentor_${suffix}@example.com`,
    password: 'MentorPassword123!',
    fullName: 'Profile Mentor',
    role: 'mentor',
    consents: requiredConsents,
  });
  const judgeAcct = await db.signUpUser({
    email: `profile_judge_${suffix}@example.com`,
    password: 'JudgePassword123!',
    fullName: 'Profile Judge',
    role: 'judge',
    consents: requiredConsents,
  });
  await db.updateJudgeExpertise(judgeAcct.user.id, ['robotics']);

  const adminToken = adminAcct.session?.access_token || `mock-jwt-${adminAcct.user.id}`;
  const mentorToken = mentorAcct.session?.access_token || `mock-jwt-${mentorAcct.user.id}`;
  const judgeToken = judgeAcct.session?.access_token || `mock-jwt-${judgeAcct.user.id}`;

  // 1. Admin /me should NOT default participantStatus to 'student'
  const adminMeRes = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${adminToken}` },
  }, mockEnv);
  assert.equal(adminMeRes.status, 200);
  const adminMe = await adminMeRes.json();
  assert.equal(adminMe.user.participantStatus, null);

  // 2. Admin can save title/org/bio cleanly without academic fields
  const adminPatch = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Operations Director',
      organization: 'Genmitra Core',
      jobRole: 'Event Director',
      bio: 'Leading floor operations and schedules.',
    }),
  }, mockEnv);
  assert.equal(adminPatch.status, 200);

  const adminMeAfter = await (await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${adminToken}` },
  }, mockEnv)).json();
  assert.equal(adminMeAfter.user.organization, 'Genmitra Core');
  assert.equal(adminMeAfter.user.jobRole, 'Event Director');
  assert.equal(adminMeAfter.user.bio, 'Leading floor operations and schedules.');

  // 3. Mentor can update expertiseDomains via /api/auth/profile
  const mentorPatch = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${mentorToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organization: 'Cloud Systems Lab',
      jobRole: 'Principal Mentor',
      expertiseDomains: ['AI', 'Cloud', 'ai'],
    }),
  }, mockEnv);
  assert.equal(mentorPatch.status, 200);
  const mentorMeAfter = await (await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${mentorToken}` },
  }, mockEnv)).json();
  assert.deepEqual(mentorMeAfter.user.expertiseDomains, ['ai', 'cloud']);

  // 4. Judge CANNOT self-certify expertiseDomains via /api/auth/profile
  const judgePatch = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${judgeToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bio: 'Robotics & embedded expert',
      expertiseDomains: ['ai', 'blockchain'],
    }),
  }, mockEnv);
  assert.equal(judgePatch.status, 200);
  const judgeMeAfter = await (await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${judgeToken}` },
  }, mockEnv)).json();
  assert.deepEqual(judgeMeAfter.user.expertiseDomains, ['robotics']);
  assert.equal(judgeMeAfter.user.bio, 'Robotics & embedded expert');

  const superAdminAcct = await db.signUpUser({
    email: `profile_sa_${suffix}@example.com`,
    password: 'SuperAdminPassword123!',
    fullName: 'Profile Super Admin',
    role: 'super_admin',
    consents: requiredConsents,
  });
  const superAdminToken = superAdminAcct.session?.access_token || `mock-jwt-${superAdminAcct.user.id}`;

  // 5. super_admin /me returns null participantStatus and saves org/title/bio cleanly
  const saMeRes = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  }, mockEnv);
  assert.equal(saMeRes.status, 200);
  const saMeJson = await saMeRes.json();
  assert.equal(saMeJson.user.role, 'super_admin');
  assert.equal(saMeJson.user.participantStatus, null);

  const saPatchRes = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Chief Platform Admin',
      organization: 'Genmitra Platforms',
      jobRole: 'Platform Director',
      bio: 'Full-access platform governance.',
    }),
  }, mockEnv);
  assert.equal(saPatchRes.status, 200);

  // 6. Break-glass ADMIN_API_TOKEN remains scoped to /api/admin/* (401 on /api/auth/me & /profile)
  const sysMeRes = await app.request('/api/auth/me', {
    headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` },
  }, mockEnv);
  assert.equal(sysMeRes.status, 401);

  const sysPatchRes = await app.request('/api/auth/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: 'Updated' }),
  }, mockEnv);
  assert.equal(sysPatchRes.status, 401);
});

test('Approved ambassador login resolves role=ambassador and gains /api/ambassadors/me access with auto-linking', async () => {
  const db = new DatabaseService(mockEnv);
  const ambEmail = `approved_amb_${Date.now()}@example.com`;
  const ambPass = 'AmbassadorPass123!';

  // 1. Ambassador applies
  const amb = await db.createAmbassadorApplication({
    name: 'Top Ambassador',
    email: ambEmail,
    phone: '9876543210',
    type: 'student_ambassador',
    college: 'Vayuthon Tech',
    termsAccepted: true,
  });

  // 2. Admin approves ambassador
  await app.request(`/api/admin/referrals/ambassadors/${amb.id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'approved' }),
  }, mockEnv);

  const { resetLink } = await db.generateAmbassadorPasswordResetLink(amb.id, 'https://vayuthon.genmitra.com/ambassadors/set-password', 'test-admin');
  const tokenHash = new URLSearchParams(new URL(resetLink).hash.slice(1)).get('token_hash');
  assert.equal((await db.recoverPassword(tokenHash, ambPass)).success, true);

  // 3. User logs in via unified /api/auth/login
  const loginRes = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ambEmail, password: ambPass }),
  }, mockEnv);

  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  assert.equal(loginJson.user.role, 'ambassador');
  const token = loginJson.session.access_token;

  // 4. Access /api/ambassadors/me
  const dashRes = await app.request('/api/ambassadors/me', {
    headers: { Authorization: `Bearer ${token}` },
  }, mockEnv);
  assert.equal(dashRes.status, 200);
  const dashJson = await dashRes.json();
  assert.equal(dashJson.success, true);
  assert.ok(dashJson.dashboard.referralCode);
  assert.equal(dashJson.dashboard.category, 'student_ambassador');

  // 5. Test auto-linking when auth_user_id was null (e.g. legacy/manual DB approval)
  const legacyEmail = `legacy_amb_${Date.now()}@example.com`;
  const legacySignup = await db.signUpUser({
    email: legacyEmail,
    password: 'LegacyPass123!',
    fullName: 'Legacy Ambassador',
    role: 'participant',
    consents: requiredConsents,
  });
  // Insert unlinked approved ambassador
  const unlinkedAmb = await db.createAmbassadorApplication({
    name: 'Legacy Ambassador',
    email: legacyEmail,
    phone: '9876543211',
    type: 'influencer',
    termsAccepted: true,
  });
  await db.updateAmbassadorStatus(unlinkedAmb.id, 'approved');

  // Query /api/ambassadors/me using user token
  const legacyToken = legacySignup.session.access_token;
  const legacyDashRes = await app.request('/api/ambassadors/me', {
    headers: { Authorization: `Bearer ${legacyToken}` },
  }, mockEnv);
  assert.equal(legacyDashRes.status, 200);
  const legacyDashJson = await legacyDashRes.json();
  assert.equal(legacyDashJson.success, true);
  assert.equal(legacyDashJson.dashboard.category, 'influencer');

  // Verify ambassador record was auto-linked to the auth user ID
  const linkedRecord = await db.getAmbassadorById(unlinkedAmb.id);
  assert.equal(linkedRecord.auth_user_id, legacySignup.user.id);
});

test('Ambassador approval and suspension preserve an existing participant session', async () => {
  const db = new DatabaseService(mockEnv);
  const email = `participant_amb_${crypto.randomUUID()}@example.com`;
  const { user } = await db.signUpUser({
    email, password: 'ParticipantPass123!', fullName: 'Participant Ambassador', role: 'participant', autoConfirm: true,
  });
  const ambassador = await db.createAmbassadorApplication({
    name: user.fullName, email, phone: '9876543210', type: 'student_ambassador', termsAccepted: true,
  });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(ambassador.id, 'https://example.com/ambassadors/set-password');
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  const headers = { Authorization: `Bearer mock-jwt-${user.id}` };
  const approved = await app.request('/api/auth/me', { headers }, mockEnv);
  assert.equal(approved.status, 200);
  const approvedUser = (await approved.json()).user;
  assert.equal(approvedUser.role, 'participant');
  assert.deepEqual(approvedUser.roles, ['participant', 'ambassador']);
  assert.equal((await app.request('/api/ambassadors/me', { headers }, mockEnv)).status, 200);

  await db.updateAmbassadorStatus(ambassador.id, 'suspended', { notes: 'Test suspension' });
  const suspended = await app.request('/api/auth/me', { headers }, mockEnv);
  assert.equal(suspended.status, 200);
  assert.deepEqual((await suspended.json()).user.roles, ['participant']);
  assert.equal((await app.request('/api/ambassadors/me', { headers }, mockEnv)).status, 403);
});

test('Admin can grant and revoke Volunteer and Helpdesk independently with an audit trail', async () => {
  const db = new DatabaseService(mockEnv);
  const createAccount = async (role) => (await db.signUpUser({
    email: `${crypto.randomUUID()}@example.com`,
    password: 'StaffRoles-Test123!',
    fullName: 'Role grant test',
    autoConfirm: true,
    role,
  })).user;

  const admin = await createAccount('admin');
  const staff = await createAccount('participant');
  const auth = (user) => ({ Authorization: `Bearer mock-jwt-${user.id}` });
  const request = (path, user = staff) => app.request(path, { headers: auth(user) }, mockEnv);
  const grantsPath = '/api/admin/staff-role-grants';
  const change = (role, granted, actor = admin, subject = staff) => worker.request(grantsPath, {
    method: 'PATCH', headers: { ...auth(actor), 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileId: subject.id, role, granted }),
  }, mockEnv);

  assert.equal((await request(`${grantsPath}?email=${encodeURIComponent(staff.email)}`)).status, 403);
  const lookup = await request(`${grantsPath}?email=${encodeURIComponent(staff.email)}`, admin);
  assert.deepEqual((await lookup.json()).account.grants, []);
  assert.equal((await change('super_admin', true)).status, 400);
  assert.equal((await change('helpdesk', true, admin, admin)).status, 409);
  assert.equal((await change('helpdesk', true, staff)).status, 403);
  assert.equal((await request('/api/helpdesk/payment-options')).status, 403);
  assert.equal((await request('/api/volunteer/roster')).status, 403);

  assert.equal((await change('volunteer', true)).status, 200);
  assert.equal((await change('helpdesk', true)).status, 200);
  assert.equal((await change('helpdesk', true)).status, 200);
  assert.equal((await request('/api/helpdesk/payment-options')).status, 200);
  assert.equal((await request('/api/volunteer/roster')).status, 200);
  const me = (await (await request('/api/auth/me')).json()).user;
  assert.equal(me.role, 'participant');
  assert.deepEqual(new Set(me.roles), new Set(['participant', 'volunteer', 'helpdesk']));
  assert.equal((await request('/api/admin/users')).status, 403);

  assert.equal((await change('helpdesk', false)).status, 200);
  assert.equal((await request('/api/helpdesk/payment-options')).status, 403);
  assert.equal((await request('/api/volunteer/roster')).status, 200);
  assert.deepEqual((await (await request('/api/auth/me')).json()).user.roles, ['participant', 'volunteer']);

  assert.deepEqual(
    mockStorage.staffRoleGrantAudit.filter((entry) => entry.profileId === staff.id)
      .map(({ role, granted, actorId }) => ({ role, granted, actorId })),
    [
      { role: 'volunteer', granted: true, actorId: admin.id },
      { role: 'helpdesk', granted: true, actorId: admin.id },
      { role: 'helpdesk', granted: false, actorId: admin.id },
    ],
  );
});


test('Worker keeps CORS and primary dashboard access when the grants table is missing', async (t) => {
  const db = new DatabaseService(mockEnv);
  const { user } = await db.signUpUser({
    email: `rollout_${crypto.randomUUID()}@example.com`,
    password: 'StaffRolloutTest123!',
    fullName: 'Staff Rollout Test',
    role: 'admin',
    autoConfirm: true,
  });
  const origin = 'http://localhost:4321';
  const headers = { Origin: origin, Authorization: `Bearer mock-jwt-${user.id}` };
  let code = 'PGRST205';
  t.mock.method(DatabaseService.prototype, 'getStaffRoleGrants', async () => {
    throw { code, message: 'Database request failed' };
  });
  t.mock.method(DatabaseService.prototype, 'getRoleGrants', async () => {
    throw { code, message: 'Database request failed' };
  });
  const session = () => worker.request('/api/auth/me', { headers }, {
    ...mockEnv, ENVIRONMENT: 'production', ALLOWED_ORIGINS: origin,
  });

  for (code of ['PGRST205', '42P01']) {
    const response = await session();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.deepEqual((await response.json()).user.roles, ['admin']);
  }

  code = '42501';
  const failure = await session();
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get('access-control-allow-origin'), origin);
  assert.equal((await failure.json()).error, 'Unable to verify staff access.');
});


test('Auth: profile rejects non-object JSON and preserves valid updates', async () => {
  const email = `profile_payload_${crypto.randomUUID()}@example.com`;
  const reg = await app.request('/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123', fullName: 'Original Name', phone: '9876543210', consents: requiredConsents }),
  }, mockEnv);
  assert.equal(reg.status, 201);
  const { session } = await reg.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` };
  const patch = (body) => app.request('/api/auth/profile', { method: 'PATCH', headers, body: JSON.stringify(body) }, mockEnv);
  for (const body of [null, [], false, 42, 'invalid']) {
    assert.equal((await patch(body)).status, 400);
  }
  assert.equal((await patch({ fullName: 'Updated Name' })).status, 200);
  const me = await app.request('/api/auth/me', { headers }, mockEnv);
  assert.equal((await me.json()).user.fullName, 'Updated Name');
});


test('Admin account mutations reject non-object JSON', async () => {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` };
  for (const [path, method] of [['/api/admin/staff', 'POST'], ['/api/admin/users/invalid-target/role', 'PATCH']]) {
    for (const body of [null, [], false, 42, 'invalid']) {
      const response = await app.request(path, { method, headers, body: JSON.stringify(body) }, mockEnv);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).success, false);
    }
  }
});

test('Admin staff provisioning uses administrative confirmation flow', async () => {
  const original = DatabaseService.prototype.signUpUser;
  const email = `staff_provision_${crypto.randomUUID()}@example.com`;
  let observed;
  DatabaseService.prototype.signUpUser = async function (params) {
    if (params.email === email) observed = params.autoConfirm;
    return original.call(this, params);
  };
  try {
    const response = await app.request('/api/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mockEnv.ADMIN_API_TOKEN}` },
      body: JSON.stringify({ email, password: 'StaffPassword123!', fullName: 'Provisioned Staff', phone: '9876543210', role: 'mentor' }),
    }, mockEnv);
    assert.equal(response.status, 201);
    assert.equal(observed, true);
    assert.equal((await response.json()).user.role, 'mentor');
  } finally {
    DatabaseService.prototype.signUpUser = original;
  }
});
