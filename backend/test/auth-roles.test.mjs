import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import { authRouter } from '../src/routes/auth.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { judgeRouter } from '../src/routes/judge.ts';
import { adminRouter } from '../src/routes/admin.ts';
import { volunteerRouter } from '../src/routes/volunteer.ts';

const mockEnv = {
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  ENVIRONMENT: 'test',
  EDITION_SLUG: '2026',
  ADMIN_API_TOKEN: 'test_super_secure_admin_token_length_32_plus_chars!',
};

const app = new Hono();
app.route('/api/auth', authRouter);
app.route('/api/squad', squadRouter);
app.route('/api/judge', judgeRouter);
app.route('/api/volunteer', volunteerRouter);
app.route('/api/admin', adminRouter);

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
        fullName: 'Captain Kirk',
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
        fullName: 'First Register',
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
        fullName: 'Second Register',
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
        fullName: 'Login Tester',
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
        fullName: 'Password Tester',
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
        fullName: 'Me Profile User',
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
        fullName: 'Just a Builder',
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
    fullName: 'QR Desk Volunteer',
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
    fullName: 'Volunteer Summary',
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

test('Judge: scoring is blocked until FINAL_JURY and a jury assignment exist', async () => {
  const email = `evaluator_${Date.now()}@example.com`;
  // Staff accounts are provisioned through the privileged service, never the
  // public registration route.
  const db = new DatabaseService(mockEnv);
  const provisioned = await db.signUpUser({
    email,
    password: 'judgePassword123',
    fullName: 'Dr. Jane Judge',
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
