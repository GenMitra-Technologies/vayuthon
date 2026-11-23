import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { seedRoundFixture } from './helpers/jury-fixtures.mjs';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { computeGlobalLeaderboard } from '../src/services/scoring-engine.ts';
import { authRouter } from '../src/routes/auth.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { adminRouter } from '../src/routes/admin.ts';
import { judgeRouter } from '../src/routes/judge.ts';

const mockEnv = {
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  ENVIRONMENT: 'test', CONSENT_HASH_SALT: consentTestSalt,
  EDITION_SLUG: '2026',
  ADMIN_API_TOKEN: 'test_super_secure_admin_token_length_32_plus_chars!',
};

const app = new Hono();
app.route('/api/auth', authRouter);
app.route('/api/squad', squadRouter);
app.route('/api/admin', adminRouter);
app.route('/api/judge', judgeRouter);

async function registerTestUser(email, role = 'participant', name = 'Test User') {
  const res = await app.request(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'password123',
        fullName: name, consents: requiredConsents,
        role,
        phone: '9876543210',
      }),
    },
    mockEnv
  );
  const data = await res.json();
  return { user: data.user, token: data.session.access_token };
}

test('VAYUTHON V2: Domain-Matched Judging, Rubric, Global Top 3 & Post-Event Feedback Suite', async (t) => {
  const db = new DatabaseService(mockEnv);
  const adminToken = mockEnv.ADMIN_API_TOKEN;

  // 1. Setup Event Configuration in FINAL_JURY stage
  await db.updateConfig('2026', {
    status: 'FINAL_JURY',
    calibration_policy_approved: true,
    allow_fallback_reviews_to_qualify: true,
  });
  const roundId = (await db.juryWorkflow().state('2026')).rounds.find(r => r.kind === 'final').id;
  const initialConfig = await db.getEventConfig('2026');
  assert.equal(initialConfig.status, 'FINAL_JURY');

  // 2. Register Judges with Specific Technical Domains using db.signUpUser directly (privileged staff role)
  async function registerJudge(email, name = 'Judge') {
    const result = await db.signUpUser({
      email,
      password: 'judgePassword123',
      fullName: name, consents: requiredConsents,
      role: 'judge',
    });
    return { user: result.user, token: result.session.access_token };
  }

  const judgeAI = await registerJudge(`judge_ai_${Date.now()}@example.com`, 'Dr. AI Expert');
  const judgeRobo = await registerJudge(`judge_robo_${Date.now()}@example.com`, 'Prof. Robotics');
  const judgeCyber = await registerJudge(`judge_cyber_${Date.now()}@example.com`, 'Sarah Cyber');
  const judgeGeneral = await registerJudge(`judge_gen_${Date.now()}@example.com`, 'Alex Generalist');

  // Admin assigns expertise domains
  await app.request(
    '/api/admin/judges/expertise',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ judgeId: judgeAI.user.id, expertiseDomains: ['ai', 'data-science', 'software'] }),
    },
    mockEnv
  );

  await app.request(
    '/api/admin/judges/expertise',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ judgeId: judgeRobo.user.id, expertiseDomains: ['robotics', 'hardware', 'drones'] }),
    },
    mockEnv
  );

  await app.request(
    '/api/admin/judges/expertise',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ judgeId: judgeCyber.user.id, expertiseDomains: ['cybersecurity', 'cloud', 'software'] }),
    },
    mockEnv
  );

  await app.request(
    '/api/admin/judges/expertise',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ judgeId: judgeGeneral.user.id, expertiseDomains: ['general'] }),
    },
    mockEnv
  );

  // 3. Register Squads with Hybrid Multi-Domain Projects & Table Locations
  const cap1 = await registerTestUser(`cap1_${Date.now()}@example.com`, 'captain', 'Captain Drone AI');
  const team1Res = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `AeroMind Autonomous ${Date.now()}`,
    problemStatement: 'Autonomous Forest Fire UAV Detection',
    solutionMedium: 'drone',
    captainName: 'Captain Drone AI',
    captainEmail: cap1.user.email,
    captainPhone: '9876543211',
    captainConsent: true, consents: requiredConsents,
    provider: 'free_exemption',
    fee: 0,
    orderId: null,
    participants: [
      {
        name: 'Captain Drone AI',
        email: cap1.user.email,
        phone: '9876543211',
        college: 'IIT Madras',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
    ],
  });
  const team1 = { id: team1Res.team_id };

  const cap2 = await registerTestUser(`cap2_${Date.now()}@example.com`, 'captain', 'Captain SecureNet');
  const team2Res = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `CyberSentinel Shield ${Date.now()}`,
    problemStatement: 'Zero-Trust AI Threat Mitigation',
    solutionMedium: 'software',
    captainName: 'Captain SecureNet',
    captainEmail: cap2.user.email,
    captainPhone: '9876543212',
    captainConsent: true, consents: requiredConsents,
    provider: 'free_exemption',
    fee: 0,
    orderId: null,
    participants: [
      {
        name: 'Captain SecureNet',
        email: cap2.user.email,
        phone: '9876543212',
        college: 'NIT Trichy',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
    ],
  });
  const team2 = { id: team2Res.team_id };

  const cap3 = await registerTestUser(`cap3_${Date.now()}@example.com`, 'captain', 'Captain GreenAgro');
  const team3Res = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: `AgroSense IoT ${Date.now()}`,
    problemStatement: 'Hyperlocal Soil Sensor & Predictive Irrigation',
    solutionMedium: 'hardware',
    captainName: 'Captain GreenAgro',
    captainEmail: cap3.user.email,
    captainPhone: '9876543213',
    captainConsent: true, consents: requiredConsents,
    provider: 'free_exemption',
    fee: 0,
    orderId: null,
    participants: [
      {
        name: 'Captain GreenAgro',
        email: cap3.user.email,
        phone: '9876543213',
        college: 'BITS Pilani',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
    ],
  });
  const team3 = { id: team3Res.team_id };

  // Set Table locations and Domain Tags
  await app.request(
    `/api/admin/teams/${team1.id}/domains`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ domainTags: ['robotics', 'drones', 'ai'], tableNumber: 'T-101' }),
    },
    mockEnv
  );

  await app.request(
    `/api/admin/teams/${team2.id}/domains`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ domainTags: ['cybersecurity', 'ai', 'software'], tableNumber: 'T-102' }),
    },
    mockEnv
  );

  await app.request(
    `/api/admin/teams/${team3.id}/domains`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ domainTags: ['hardware', 'sensors'], tableNumber: 'T-201' }),
    },
    mockEnv
  );

  await t.test('Table edits warn about duplicate numbers without changing judging data', async () => {
    const setTable = (id, body, token = adminToken, env = mockEnv) => app.request(
      `/api/admin/teams/${id}/table`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      },
      env,
    );
    assert.equal((await setTable(team1.id, { tableNumber: 'A-1' }, judgeAI.token)).status, 403);
    assert.equal((await setTable(team1.id, { tableNumber: 'A-1' }, adminToken, { ...mockEnv, EDITION_SLUG: 'other' })).status, 404);

    assert.deepEqual(await (await setTable(team1.id, { tableNumber: ' B-17 ' })).json(), {
      success: true, tableNumber: 'B-17',
    });
    const roster = await app.request('/api/admin/registrations', {
      headers: { Authorization: `Bearer ${adminToken}` },
    }, mockEnv);
    assert.equal((await roster.json()).teams.find((team) => team.id === team1.id).tableNumber, 'B-17');

    const duplicate = await setTable(team2.id, { tableNumber: 'b-17' });
    assert.equal(duplicate.status, 409);
    assert.ok((await duplicate.json()).conflict);
    assert.equal((await setTable(team2.id, { tableNumber: 'b-17', allowDuplicate: true })).status, 200);
    assert.deepEqual(await (await setTable(team2.id, { tableNumber: '' })).json(), {
      success: true, tableNumber: null,
    });
    await setTable(team1.id, { tableNumber: 'T-101' });
    await setTable(team2.id, { tableNumber: 'T-102' });
  });

  await db.updateConfig('2026',{status:'EVALUATION'});
  await seedRoundFixture(db,{kind:'floor'});
  await t.test('Phase 1: Deterministic Domain-Matched Judge Assignment & Workload Balancing', async () => {
    const autoAssignRes = await app.request(
      '/api/admin/judging/auto-assign',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ minJudgesPerSquad: 2, balanceWorkloads: true, allowGeneralistFallback: true }),
      },
      mockEnv
    );
    const assignData = await autoAssignRes.json();
    assert.equal(assignData.success, true);
    assert.ok(assignData.newAssignmentsCount >= 6, 'Should assign 2 judges per squad across 3 squads');

    // Verify matrix output
    const matrixRes = await app.request(
      '/api/admin/judging/matrix',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      mockEnv
    );
    const matrixData = await matrixRes.json();
    assert.equal(matrixData.success, true);
    assert.equal(matrixData.matrix.length, 3);

    // Verify Team 1 (robotics + ai) was matched with Dr. AI and Prof. Robotics
    const rowTeam1 = matrixData.matrix.find((r) => r.teamId === team1.id);
    assert.ok(rowTeam1);
    assert.equal(rowTeam1.tableNumber, 'T-101');
    assert.deepEqual(rowTeam1.domainTags, ['robotics', 'drones', 'ai']);
    const team1JudgeIds = rowTeam1.assignedJudges.map((j) => j.judgeId);
    assert.ok(team1JudgeIds.includes(judgeRobo.user.id), 'Team 1 should match Robotics judge');
    assert.ok(team1JudgeIds.includes(judgeAI.user.id), 'Team 1 should match AI judge');

    // Verify Team 2 (cyber + ai) was matched with Cyber and AI judges
    const rowTeam2 = matrixData.matrix.find((r) => r.teamId === team2.id);
    assert.ok(rowTeam2);
    const team2JudgeIds = rowTeam2.assignedJudges.map((j) => j.judgeId);
    assert.ok(team2JudgeIds.includes(judgeCyber.user.id), 'Team 2 should match Cyber judge');
    assert.ok(team2JudgeIds.includes(judgeAI.user.id), 'Team 2 should match AI judge');
  });

  await db.updateConfig('2026',{status:'FINAL_JURY'});
  await seedRoundFixture(db, { kind: 'final', teamIds: [team1.id,team2.id,team3.id], judgeIds: [judgeAI.user.id,judgeRobo.user.id,judgeCyber.user.id,judgeGeneral.user.id] });

  await t.test('Phase 1: Conflict of Interest Prevention (Judges Scoring Own Squad)', async () => {
    // Register judge with same organization as Team 1 participant ('IIT Madras')
    const conflictedJudge = await db.signUpUser({
      email: `conflict_${Date.now()}@example.com`,
      password: 'password123',
      fullName: 'Prof. Madras Alum', consents: requiredConsents,
      role: 'judge',
      organization: 'IIT Madras',
    });

    const isConflicted = await db.isJudgeConflictedWithSquad(conflictedJudge.user.id, team1.id);
    assert.equal(isConflicted, true);

    // If an evaluation submission is attempted by a conflicted judge, it throws
    await assert.rejects(
      async () => {
        await db.submitEvaluation(conflictedJudge.user.id, '2026', {
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 20,
          scoreFeasibility: 20,
          scorePresentation: 20,
          scoreImpact: 20,
          feedbackStrengths: 'Great effort and execution',
          feedbackImprovements: 'None observed at this stage',
          feedbackNextSteps: 'Deploy into production field',
        });
      },
      /Conflict of interest/
    );
  });

  await t.test('Phase 2 & 3: Mobile Roving Judge Teams List & Server-Side Rubric Validation', async () => {
    // Dr. AI queries /api/judge/teams
    const teamsRes = await app.request(
      '/api/judge/teams',
      { headers: { Authorization: `Bearer ${judgeAI.token}` } },
      mockEnv
    );
    const teamsData = await teamsRes.json();
    assert.equal(teamsData.success, true);
    assert.equal(teamsData.stageOpen, true);
    assert.ok(teamsData.teams.length >= 2, 'Judge AI should be assigned to at least Team 1 and Team 2');

    const firstSquad = teamsData.teams[0];
    assert.ok(firstSquad.tableNumber, 'Must include table number for roving');
    assert.ok(firstSquad.domainTags.length > 0, 'Must include domain tags');
    assert.ok(firstSquad.matchedExpertise.length > 0, 'Must display matched expertise tags');

    // Rubric Criterion Validation: Out of bounds (> 25) rejected
    const invalidRubricRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 30, // Exceeds 25 max
          scoreTechnicalDepth: 20,
          scoreLiveDemo: 20,
          scoreImpact: 20,
          feedbackStrengths: 'Novel perception stack.',
          feedbackImprovements: 'Edge power draw high.',
          feedbackNextSteps: 'Quantize TensorRT model.',
        }),
      },
      mockEnv
    );
    assert.equal(invalidRubricRes.status, 400, 'Score > 25 must be rejected by Zod schema');

    // Unassigned judge scoring attempt rejected
    const unassignedJudge = await registerJudge(`unassigned_${Date.now()}@example.com`, 'Unassigned Judge');
    const unassignedEvalRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${unassignedJudge.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 20,
          scoreTechnicalDepth: 20,
          scoreLiveDemo: 20,
          scoreImpact: 20,
          feedbackStrengths: 'Good work',
          feedbackImprovements: 'Need tests',
          feedbackNextSteps: 'Benchmark',
        }),
      },
      mockEnv
    );
    assert.equal(unassignedEvalRes.status, 403, 'Unassigned judge cannot score squad');
  });

  await t.test('Phase 2 & 3: Evaluation Lifecycle - Draft Saving, Validation, Overwrite Protection & Submission', async () => {
    // 1. Draft evaluation creation: missing feedback and partial score allowed in draft mode
    const draftRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'draft',
          scoreInnovation: 24,
          feedbackStrengths: 'Partial draft note',
        }),
      },
      mockEnv
    );
    assert.equal(draftRes.status, 200);
    const draftData = await draftRes.json();
    assert.equal(draftData.evaluation.status, 'draft', 'New evaluation without full submission must be in draft status');

    // 2. Draft evaluations do not contribute to leaderboard or qualification
    const matrixRes = await app.request(
      '/api/admin/judging/matrix',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      mockEnv
    );
    const matrixData = await matrixRes.json();
    const team1Matrix = matrixData.matrix.find((r) => r.teamId === team1.id);
    assert.equal(team1Matrix.completedCount, 0, 'Draft evaluations must not count as completed reviews');
    assert.ok(team1Matrix.assignedJudges.some((j) => j.evaluationStatus === 'draft'), 'Evaluation status in matrix must be draft');

    // 3. Submitting incomplete evaluation (status === "submitted" with feedback < 5 chars) is rejected
    const invalidSubRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 24,
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 25,
          scoreImpact: 23,
          feedbackStrengths: 'OK', // Too short (< 5 chars)
          feedbackImprovements: '',
          feedbackNextSteps: '',
        }),
      },
      mockEnv
    );
    assert.ok([400, 500].includes(invalidSubRes.status), 'Submitting scorecard with missing/short feedback must be rejected');

    // 4. Submitting valid, complete evaluation transitions to 'submitted'
    const validSubRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 24,
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 25,
          scoreImpact: 23,
          feedbackStrengths: 'Exceptional autonomous vision pipeline and low-latency quadcopter trajectory.',
          feedbackImprovements: 'Battery endurance under continuous optical flow processing needs optimization.',
          feedbackNextSteps: 'Transition model inference to onboard NPU and conduct wind tunnel trials.',
          notesPrivate: 'Top contender for Grand Champion.',
        }),
      },
      mockEnv
    );
    assert.equal(validSubRes.status, 200);
    const validData = await validSubRes.json();
    assert.equal(validData.evaluation.status, 'submitted');

    // 5. Repeated idempotent submission returns deterministically without error
    const repeatedSubRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 24,
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 25,
          scoreImpact: 23,
          feedbackStrengths: 'Exceptional autonomous vision pipeline and low-latency quadcopter trajectory.',
          feedbackImprovements: 'Battery endurance under continuous optical flow processing needs optimization.',
          feedbackNextSteps: 'Transition model inference to onboard NPU and conduct wind tunnel trials.',
          notesPrivate: 'Top contender for Grand Champion.',
        }),
      },
      mockEnv
    );
    assert.equal(repeatedSubRes.status, 200, 'Idempotent re-submission must succeed deterministically');

    // 6. Overwrite protection: modifying an already-submitted evaluation without correctionReason is rejected
    const silentOverwriteRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 20, // Modified score
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 25,
          scoreImpact: 23,
          feedbackStrengths: 'Exceptional autonomous vision pipeline and low-latency quadcopter trajectory.',
          feedbackImprovements: 'Battery endurance under continuous optical flow processing needs optimization.',
          feedbackNextSteps: 'Transition model inference to onboard NPU and conduct wind tunnel trials.',
        }),
      },
      mockEnv
    );
    assert.equal(silentOverwriteRes.status, 409);
    const silentErr = await silentOverwriteRes.json();
    assert.ok(silentErr.error.includes('correction reason'), 'Must require auditable correction reason');

    // 7. Authorized correction with correctionReason succeeds and records audit entry
    const correctionRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 24,
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 25,
          scoreImpact: 23,
          feedbackStrengths: 'Exceptional autonomous vision pipeline and low-latency quadcopter trajectory.',
          feedbackImprovements: 'Battery endurance under continuous optical flow processing needs optimization.',
          feedbackNextSteps: 'Transition model inference to onboard NPU and conduct wind tunnel trials.',
          notesPrivate: 'Top contender for Grand Champion.',
          correctionReason: 'Confirmed live demonstration obstacle avoidance capability upon second run.',
        }),
      },
      mockEnv
    );
    assert.equal(correctionRes.status, 200);

    // 8. Judge Robo submits second evaluation for Team 1 -> 23 + 24 + 24 + 24 = 95
    const evalRobo1 = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeRobo.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 23,
          scoreTechnicalDepth: 24,
          scoreLiveDemo: 24,
          scoreImpact: 24,
          feedbackStrengths: 'Robust frame design, flawless hover stability, and failsafe motor cutoffs.',
          feedbackImprovements: 'Propeller shroud vibrations observed during high-yaw transitions.',
          feedbackNextSteps: 'Dampen carbon fiber mounting arms and add dual-IMU redundancy.',
          notesPrivate: 'Impressive live demonstration.',
        }),
      },
      mockEnv
    );
    assert.equal(evalRobo1.status, 200);

    // 2. Team 2 Scorecards:
    // Judge Cyber -> 22 + 23 + 21 + 22 = 88
    const evalCyber2 = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeCyber.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team2.id,
          status: 'submitted',
          scoreInnovation: 22,
          scoreTechnicalDepth: 23,
          scoreLiveDemo: 21,
          scoreImpact: 22,
          feedbackStrengths: 'Strong zero-trust architecture, automated eBPF kernel event inspection.',
          feedbackImprovements: 'Live dashboard lagged slightly under simulated 50k pps syn-flood attack.',
          feedbackNextSteps: 'Optimize ring buffer consumption in userspace Go daemon.',
        }),
      },
      mockEnv
    );
    assert.equal(evalCyber2.status, 200);

    // Judge AI -> 21 + 22 + 23 + 22 = 88
    const evalAI2 = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team2.id,
          status: 'submitted',
          scoreInnovation: 21,
          scoreTechnicalDepth: 22,
          scoreLiveDemo: 23,
          scoreImpact: 22,
          feedbackStrengths: 'Clean anomaly detection autoencoder with low false positive rate on benchmark dataset.',
          feedbackImprovements: 'Model drift detection is not yet automated for evolving payloads.',
          feedbackNextSteps: 'Integrate online continual learning with reservoir sampling.',
        }),
      },
      mockEnv
    );
    assert.equal(evalAI2.status, 200);

    // 3. Team 3 Scorecards:
    // Judge Robo -> 18 + 19 + 18 + 18 = 73
    const evalRobo3 = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeRobo.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team3.id,
          status: 'submitted',
          scoreInnovation: 18,
          scoreTechnicalDepth: 19,
          scoreLiveDemo: 18,
          scoreImpact: 18,
          feedbackStrengths: 'Practical capacitive soil probes and reliable LoRaWAN packet uplink.',
          feedbackImprovements: 'Field sensor enclosure needs IP67 weather sealing.',
          feedbackNextSteps: 'Test solar energy harvesting circuit during simulated overcast days.',
        }),
      },
      mockEnv
    );
    assert.equal(evalRobo3.status, 200);

    // Judge General -> 19 + 18 + 19 + 19 = 75
    const evalGen3 = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeGeneral.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team3.id,
          status: 'submitted',
          scoreInnovation: 19,
          scoreTechnicalDepth: 18,
          scoreLiveDemo: 19,
          scoreImpact: 19,
          feedbackStrengths: 'High relevance to local farmers and cost-effective bill of materials.',
          feedbackImprovements: 'User mobile app needs offline sync when GSM signal is unavailable.',
          feedbackNextSteps: 'Pilot with 5 local farming cooperatives for usability validation.',
        }),
      },
      mockEnv
    );
    assert.equal(evalGen3.status, 200);
  });

  await t.test('Phase 4: Dais Presentation, Participant Secret Voting & Audience Choice Award', async () => {
    // 1. Admin enables presentation ranking and sets active presenter (Team 3)
    await app.request(
      '/api/admin/presentation/config',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ enabled: true }),
      },
      mockEnv
    );

    const setPresRes = await app.request(
      '/api/admin/presentation/set-presenting',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ presentingTeamId: team3.id }),
      },
      mockEnv
    );
    assert.equal(setPresRes.status, 200);

    // 2. Participant from Team 1 casts ballot for Team 3 (Rating: 9/10)
    const voteRes = await app.request(
      '/api/squad/presentation/rank',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cap1.token}` },
        body: JSON.stringify({ scores: { overall: 9 } }),
      },
      mockEnv
    );
    assert.equal(voteRes.status, 200);

    // 3. Self-Voting Rejection: Captain 3 voting for Team 3 must be blocked
    const selfVoteRes = await app.request(
      '/api/squad/presentation/rank',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cap3.token}` },
        body: JSON.stringify({ scores: { overall: 10 } }),
      },
      mockEnv
    );
    assert.equal(selfVoteRes.status, 403, 'Self-voting must be rejected');

    // 4. Admin closes voting window
    await app.request(
      '/api/admin/presentation/set-presenting',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ presentingTeamId: null }),
      },
      mockEnv
    );

    // 5. Voting after window closed must be rejected
    const lateVoteRes = await app.request(
      '/api/squad/presentation/rank',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cap2.token}` },
        body: JSON.stringify({ scores: { overall: 8 } }),
      },
      mockEnv
    );
    assert.equal(lateVoteRes.status, 403, 'Late voting when window closed must be rejected');
  });

  // Every finalist is evaluated by the shared final panel. Extra panel
  // scorecards use the established mean so the ranking assertions stay exact.
  for (const [team, average] of [[team1,95],[team2,88],[team3,74]]) {
    for (const judge of [judgeAI,judgeRobo,judgeCyber,judgeGeneral]) {
      if (!mockStorage.evaluations.some(e => e.round_id===roundId && e.team_id===team.id && e.judge_id===judge.user.id)) {
        await db.submitEvaluation(judge.user.id,'2026',{ roundId,teamId:team.id,status:'submitted',scoreInnovation:average/4,scoreFeasibility:average/4,scorePresentation:average/4,scoreImpact:average/4,feedbackStrengths:'Verified final demonstration',feedbackImprovements:'Add more integration tests',feedbackNextSteps:'Run supervised field trials' });
      }
    }
  }
  await db.juryAction('2026','system_admin','close',{kind:'final',reason:'All final panel scorecards completed.'});

  await t.test('Phase 5: Global Leaderboard, Calibration Diagnostics & 5-Tier Tie-Breaking', async () => {
    const lbRes = await app.request(
      '/api/admin/scoring/leaderboard',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      mockEnv
    );
    const lbData = await lbRes.json();
    assert.equal(lbData.success, true);
    assert.equal(lbData.totalEligibleSquads, 3);
    assert.equal(lbData.leaderboard.length, 3);

    // Check Calibration Diagnostics
    assert.ok(lbData.calibration);
    assert.ok(['CALIBRATED', 'RAW_SCORE_WITH_OVERLAP_DIAGNOSTIC', 'INSUFFICIENT_CROSS_PANEL_OVERLAP', 'SINGLE_PANEL'].includes(lbData.calibration.status));
    assert.equal(typeof lbData.calibration.crossPanelOverlapRatio, 'number');

    // Check Rankings:
    // Team 1: Raw score = 95.00
    // Team 2: Raw score = 88.00
    // Team 3: Raw score = 74.00
    assert.equal(lbData.leaderboard[0].teamId, team1.id);
    assert.equal(lbData.leaderboard[0].finalJuryScore, 95);
    assert.equal(lbData.leaderboard[1].teamId, team2.id);
    assert.equal(lbData.leaderboard[1].finalJuryScore, 88);
    assert.equal(lbData.leaderboard[2].teamId, team3.id);
    assert.equal(lbData.leaderboard[2].finalJuryScore, 74);

    // Verify Audience Choice does NOT alter jury ranking
    assert.ok(lbData.audienceChoiceRankings);
    assert.equal(lbData.audienceChoiceRankings.length, 1);
    assert.equal(lbData.audienceChoiceRankings[0].teamId, team3.id);
    assert.equal(lbData.audienceChoiceRankings[0].averageRating, 9);
    // Despite winning audience choice, Team 3 remains 3rd in jury score
    assert.equal(lbData.leaderboard[2].teamId, team3.id);
  });

  await t.test('Phase 5: Deterministic Tie-Breaking Engine In-Memory Simulation', () => {
    // Two teams with identical 90.00 final jury score:
    // Team X: Innovation 25, Tech 20, Demo 25, Impact 20 -> Total 90
    // Team Y: Innovation 23, Tech 25, Demo 22, Impact 20 -> Total 90
    const squads = [
      { id: 'squad-y', teamName: 'Team Y', status: 'confirmed', domainTags: ['software'] },
      { id: 'squad-x', teamName: 'Team X', status: 'confirmed', domainTags: ['software'] },
    ];
    const evals = [
      {
        roundId,
        teamId: 'squad-y',
        status: 'submitted',
        judgeId: 'j1',
        scoreInnovation: 23,
        scoreFeasibility: 25,
        scorePresentation: 22,
        scoreImpact: 20,
        totalScore: 90,
      },
      {
        roundId,
        teamId: 'squad-x',
        status: 'submitted',
        judgeId: 'j2',
        scoreInnovation: 25,
        scoreFeasibility: 20,
        scorePresentation: 25,
        scoreImpact: 20,
        totalScore: 90,
      },
    ];

    const result = computeGlobalLeaderboard(squads, evals, [], '2026', 1);
    assert.equal(result.leaderboard[0].teamId, 'squad-x', 'Team X wins tie-break on Domain Innovation (25 vs 23)');
    assert.equal(result.leaderboard[1].teamId, 'squad-y');
    assert.ok(result.leaderboard[1].tieBreakReason?.includes('Domain Innovation'));

    // Test Ex-Aequo tie across all 5 criteria blocks official podium lock
    const tiedEvals = [
      { teamId: 'squad-y', status: 'submitted', judgeId: 'j1', scoreInnovation: 25, scoreFeasibility: 25, scorePresentation: 20, scoreImpact: 20, totalScore: 90 },
      { teamId: 'squad-x', status: 'submitted', judgeId: 'j2', scoreInnovation: 25, scoreFeasibility: 25, scorePresentation: 20, scoreImpact: 20, totalScore: 90 },
      { teamId: 'squad-z', status: 'submitted', judgeId: 'j3', scoreInnovation: 20, scoreFeasibility: 20, scorePresentation: 20, scoreImpact: 20, totalScore: 80 },
    ];
    const tiedSquads = [
      { id: 'squad-y', teamName: 'Team Y', status: 'confirmed', domainTags: ['software'] },
      { id: 'squad-x', teamName: 'Team X', status: 'confirmed', domainTags: ['software'] },
      { id: 'squad-z', teamName: 'Team Z', status: 'confirmed', domainTags: ['software'] },
    ];
    const tiedResult = computeGlobalLeaderboard(tiedSquads, tiedEvals, [], '2026', 1);
    assert.equal(tiedResult.readinessForPodiumLock.isReady, false, 'Unresolved tie in top 3 must block official podium lock');
    assert.ok(tiedResult.readinessForPodiumLock.blockers.some((b) => b.includes('Unresolved tie')));

    // Test Insufficient calibration blocks official podium lock
    // Disjoint single judge assignments with 0% overlap
    const disjointEvals = [
      { teamId: 'squad-y', status: 'submitted', judgeId: 'j1', scoreInnovation: 25, scoreFeasibility: 24, scorePresentation: 20, scoreImpact: 20, totalScore: 89 },
      { teamId: 'squad-x', status: 'submitted', judgeId: 'j2', scoreInnovation: 24, scoreFeasibility: 24, scorePresentation: 20, scoreImpact: 20, totalScore: 88 },
      { teamId: 'squad-z', status: 'submitted', judgeId: 'j3', scoreInnovation: 20, scoreFeasibility: 20, scorePresentation: 20, scoreImpact: 20, totalScore: 80 },
    ];
    const disjointResult = computeGlobalLeaderboard(tiedSquads, disjointEvals, [], '2026', 1);
    assert.equal(disjointResult.calibration.isReliable, false);
    assert.equal(disjointResult.readinessForPodiumLock.isReady, false, 'Uncalibrated disjoint panels must block podium lock');
    assert.ok(disjointResult.readinessForPodiumLock.blockers.some((b) => b.includes('Calibration requirements unmet')));
  });

  await t.test('Phase 5 & 6: Top 5 Review, Atomic Podium Lock & Database Prize Mapping', async () => {
    // 1. Review Top 3
    const top3Res = await app.request(
      '/api/admin/scoring/top3',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      mockEnv
    );
    const top3Data = await top3Res.json();
    assert.equal(top3Data.success, true);
    assert.equal(top3Data.top5Preview.length, 3);
    assert.equal(top3Data.readiness.isReady, true);

    // 2. Reject foreign / invalid prize IDs
    const invalidPrizeLockRes = await app.request(
      '/api/admin/scoring/lock-podium',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decisionReason: 'Verified shared final panel ranking.',
          confirmedWinners: [
            { teamId: team1.id, rank: 1, prizeId: 'prz-foreign-999' },
            { teamId: team2.id, rank: 2, prizeId: 'prz-2' },
            { teamId: team3.id, rank: 3, prizeId: 'prz-3' },
          ],
        }),
      },
      mockEnv
    );
    assert.equal(invalidPrizeLockRes.status, 400);
    const invalidPrizeData = await invalidPrizeLockRes.json();
    assert.ok(invalidPrizeData.error.includes('prizes must belong'), 'Must reject foreign edition prize ID');

    // 3. Lock Official Podium Atomically with Valid 2026 Edition Prizes
    const lockRes = await app.request(
      '/api/admin/scoring/lock-podium',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decisionReason: 'Verified shared final panel ranking.',
          confirmedWinners: [
            { teamId: team1.id, rank: 1, prizeId: 'prz-1' },
            { teamId: team2.id, rank: 2, prizeId: 'prz-2' },
            { teamId: team3.id, rank: 3, prizeId: 'prz-3' },
          ],
        }),
      },
      mockEnv
    );
    const lockData = await lockRes.json();
    assert.equal(lockData.success, true);
    assert.equal(lockData.podiumLock.prize_mappings[0].teamId, team1.id);
    assert.equal(lockData.podiumLock.prize_mappings[1].teamId, team2.id);
    assert.equal(lockData.podiumLock.prize_mappings[2].teamId, team3.id);
    assert.equal(lockData.podiumLock.prize_mappings[0].prizeId, 'prz-1');
    assert.equal(lockData.podiumLock.prize_mappings[1].prizeId, 'prz-2');
    assert.equal(lockData.podiumLock.prize_mappings[2].prizeId, 'prz-3');

    // 4. Duplicate lock request with identical winners returns deterministically
    const duplicateLockRes = await app.request(
      '/api/admin/scoring/lock-podium',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decisionReason: 'Verified shared final panel ranking.',
          confirmedWinners: [
            { teamId: team1.id, rank: 1, prizeId: 'prz-1' },
            { teamId: team2.id, rank: 2, prizeId: 'prz-2' },
            { teamId: team3.id, rank: 3, prizeId: 'prz-3' },
          ],
        }),
      },
      mockEnv
    );
    assert.equal(duplicateLockRes.status, 200);

    // 5. Modifying submitted evaluation after podium lock is rejected
    const evalAfterLockRes = await app.request(
      '/api/judge/evaluate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judgeAI.token}` },
        body: JSON.stringify({
          roundId,
          teamId: team1.id,
          status: 'submitted',
          scoreInnovation: 20,
          scoreTechnicalDepth: 20,
          scoreLiveDemo: 20,
          scoreImpact: 20,
          feedbackStrengths: 'Attempt to overwrite locked score',
          feedbackImprovements: 'No further improvements noted',
          feedbackNextSteps: 'Proceed to stage awards presentation',
          correctionReason: 'Unauthorized modification post-lock',
        }),
      },
      mockEnv
    );
    assert.equal(evalAfterLockRes.status, 409);
    const evalAfterLockData = await evalAfterLockRes.json();
    assert.ok(evalAfterLockData.error.includes('podium is locked'), 'Must reject score modification after podium lock');
  });

  await t.test('Phase 6: Official Results Publication, Immediate Feedback Release & Squad Isolation', async () => {
    // 1. Before official publication: Participant cannot access feedback -> 403 Forbidden
    const fbResBeforePub = await app.request(
      '/api/squad/feedback',
      { headers: { Authorization: `Bearer ${cap1.token}` } },
      mockEnv
    );
    assert.equal(fbResBeforePub.status, 403, 'Squad cannot view feedback before results are published');
    const fbDataBeforePub = await fbResBeforePub.json();
    assert.equal(fbDataBeforePub.gateClosed, true);
    assert.ok(fbDataBeforePub.message.includes('once official results are published'));

    // 2. Before official publication: Enabling feedback release switch MUST be rejected
    const earlyReleaseRes = await app.request(
      '/api/admin/event/release-feedback',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
      mockEnv
    );
    assert.equal(earlyReleaseRes.status, 400, 'Releasing feedback before official publication must be rejected');
    const earlyReleaseData = await earlyReleaseRes.json();
    assert.ok(earlyReleaseData.error.includes('before official results are published'));

    // 3. Reject invalid event statuses in canonical lifecycle
    await assert.rejects(
      async () => db.updateConfig('2026', { status: 'ENDED' }),
      /Invalid event status 'ENDED'/
    );
    await assert.rejects(
      async () => db.updateConfig('2026', { status: 'HACKATHON_LIVE' }),
      /Invalid event status 'HACKATHON_LIVE'/
    );

    // 4. Admin Publishes Official Results -> status transitions to RESULTS_PUBLISHED
    const pubRes = await app.request(
      '/api/admin/event/publish-results',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
      mockEnv
    );
    assert.equal(pubRes.status, 200);

    // Re-locking after publication is blocked
    const lockAfterPubRes = await app.request(
      '/api/admin/scoring/lock-podium',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          decisionReason: 'Verified shared final panel ranking.',
          confirmedWinners: [
            { teamId: team1.id, rank: 1, prizeId: 'prz-1' },
            { teamId: team2.id, rank: 2, prizeId: 'prz-2' },
            { teamId: team3.id, rank: 3, prizeId: 'prz-3' },
          ],
        }),
      },
      mockEnv
    );
    assert.equal(lockAfterPubRes.status, 400);
    const lockAfterPubData = await lockAfterPubRes.json();
    assert.ok(lockAfterPubData.error.includes('already published'));

    // 5. Results published, but feedback_released switch not yet toggled -> 403 Forbidden with pending auth message
    const fbResBeforeSwitch = await app.request(
      '/api/squad/feedback',
      { headers: { Authorization: `Bearer ${cap1.token}` } },
      mockEnv
    );
    assert.equal(fbResBeforeSwitch.status, 403);
    const fbDataBeforeSwitch = await fbResBeforeSwitch.json();
    assert.ok(fbDataBeforeSwitch.message.includes('pending organizer authorization'));

    // 6. Admin releases feedback immediately after results publication (WITHOUT requiring ENDED or ARCHIVED)
    const releaseRes = await app.request(
      '/api/admin/event/release-feedback',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
      mockEnv
    );
    assert.equal(releaseRes.status, 200);
    const releaseData = await releaseRes.json();
    assert.equal(releaseData.success, true);

    // Confirm event status is STILL RESULTS_PUBLISHED (event did NOT need to be marked ENDED or ARCHIVED)
    const currentConfig = await db.getEventConfig('2026');
    assert.equal(currentConfig.status, 'RESULTS_PUBLISHED');
    assert.notEqual(currentConfig.status, 'ENDED');
    assert.notEqual(currentConfig.status, 'ARCHIVED');

    // 7. Squad 1 can now access constructive feedback immediately
    const fbResUnlocked = await app.request(
      '/api/squad/feedback',
      { headers: { Authorization: `Bearer ${cap1.token}` } },
      mockEnv
    );
    assert.equal(fbResUnlocked.status, 200, 'Squad can access feedback immediately after RESULTS_PUBLISHED without event ending');
    const fbDataUnlocked = await fbResUnlocked.json();
    assert.equal(fbDataUnlocked.success, true);
    assert.equal(fbDataUnlocked.gateOpen, true);
    assert.equal(fbDataUnlocked.scorecards.length, 4, 'Team 1 should receive 4 judge scorecards');

    // Verify Constructive Content Present
    const sc = fbDataUnlocked.scorecards[0];
    assert.ok(sc.strengths.length > 0);
    assert.ok(sc.improvements.length > 0);
    assert.ok(sc.nextSteps.length > 0);
    assert.ok(sc.scores.total > 0);

    // CRITICAL PRIVACY CHECK: Private judge notes must NEVER be disclosed to participants
    assert.equal(sc.notesPrivate, undefined, 'Private judge notes must never be exposed to squad');
    const rawJsonStr = JSON.stringify(fbDataUnlocked);
    assert.ok(!rawJsonStr.includes('Top contender for Grand Champion'), 'Private notes leaked in payload!');

    // 8. Squad Isolation Check: Team 2 receives only Team 2's feedback
    const fbResTeam2 = await app.request(
      '/api/squad/feedback',
      { headers: { Authorization: `Bearer ${cap2.token}` } },
      mockEnv
    );
    const fbDataTeam2 = await fbResTeam2.json();
    assert.equal(fbDataTeam2.success, true);
    assert.ok(fbDataTeam2.scorecards[0].strengths.includes('zero-trust'));

    // 9. Unauthorized / unauthenticated feedback access is rejected
    const unauthRes = await app.request('/api/squad/feedback', {}, mockEnv);
    assert.equal(unauthRes.status, 401);
  });
});
