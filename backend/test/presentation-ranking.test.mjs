import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import { authRouter } from '../src/routes/auth.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { adminRouter } from '../src/routes/admin.ts';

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

test('Presentation Ranking: Full Lifecycle (Secret Ballot, Participant Voting, Admin Publish, Anonymity)', async () => {
  const db = new DatabaseService(mockEnv);

  // 1. Admin Token
  const adminToken = mockEnv.ADMIN_API_TOKEN;

  // 2. Setup Presenting Squad (Team Alpha)
  const captainA = await registerTestUser(`cap_a_${Date.now()}@example.com`, 'captain', 'Captain Alpha');
  const teamAlphaRes = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Alpha Drones',
    problemStatement: 'Autonomous Airspace Mesh',
    solutionMedium: 'drone',
    captainName: 'Captain Alpha',
    captainEmail: captainA.user.email,
    captainPhone: '9876543210',
    captainConsent: true, consents: requiredConsents,
    provider: 'free_exemption',
    fee: 0,
    orderId: null,
    participants: [
      {
        name: 'Captain Alpha',
        email: captainA.user.email,
        phone: '9876543210',
        college: 'Test College',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
    ],
  });
  const teamAlphaId = teamAlphaRes.team_id;

  // 3. Setup Second Squad (Team Beta) with 2 participants
  const captainB = await registerTestUser(`cap_b_${Date.now()}@example.com`, 'captain', 'Captain Beta');
  const memberB2 = await registerTestUser(`mem_b2_${Date.now()}@example.com`, 'participant', 'Member Beta Two');
  const teamBetaRes = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Beta Bots',
    problemStatement: 'Warehouse Swarm Robotics',
    solutionMedium: 'hardware',
    captainName: 'Captain Beta',
    captainEmail: captainB.user.email,
    captainPhone: '9876543211',
    captainConsent: true, consents: requiredConsents,
    provider: 'free_exemption',
    fee: 0,
    orderId: null,
    participants: [
      {
        name: 'Captain Beta',
        email: captainB.user.email,
        phone: '9876543211',
        college: 'Test College',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: true,
      },
      {
        name: 'Member Beta Two',
        email: memberB2.user.email,
        phone: '9876543212',
        college: 'Test College',
        degree: 'B.Tech',
        graduationYear: 2026,
        isCaptain: false,
      },
    ],
  });
  const teamBetaId = teamBetaRes.team_id;

  // Verify initial state: presentation ranking disabled
  const initSquadRes = await app.request(
    '/api/squad/presentation/active',
    { headers: { Authorization: `Bearer ${captainB.token}` } },
    mockEnv
  );
  assert.equal(initSquadRes.status, 200);
  const initSquadData = await initSquadRes.json();
  assert.equal(initSquadData.enabled, false);
  assert.equal(initSquadData.presenting, null);

  // 4. Admin configures presentation: scale 1-10, sets Team Alpha as presenting, enables ranking
  const adminConfigRes = await app.request(
    '/api/admin/presentation/config',
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        enabled: true,
        presentingTeamId: teamAlphaId,
        config: {
          mode: 'single',
          scaleMin: 1,
          scaleMax: 10,
          allowFeedback: true,
          criteria: [{ key: 'overall', label: 'Overall Rating', max: 10 }],
        },
      }),
    },
    mockEnv
  );
  assert.equal(adminConfigRes.status, 200);

  // 5. Team Beta participant views active presentation
  const betaViewRes = await app.request(
    '/api/squad/presentation/active',
    { headers: { Authorization: `Bearer ${captainB.token}` } },
    mockEnv
  );
  assert.equal(betaViewRes.status, 200);
  const betaViewData = await betaViewRes.json();
  assert.equal(betaViewData.enabled, true);
  assert.equal(betaViewData.isSelf, false);
  assert.equal(betaViewData.presenting.teamName, 'Alpha Drones');
  assert.equal(betaViewData.presenting.problemStatement, 'Autonomous Airspace Mesh');
  assert.equal(betaViewData.myRanking, null);

  // 6. Presenting Squad (Team Alpha) views active presentation
  const alphaViewRes = await app.request(
    '/api/squad/presentation/active',
    { headers: { Authorization: `Bearer ${captainA.token}` } },
    mockEnv
  );
  assert.equal(alphaViewRes.status, 200);
  const alphaViewData = await alphaViewRes.json();
  assert.equal(alphaViewData.isSelf, true);

  // 7. Presenting Squad attempts self-ranking: rejected with 403
  const selfVoteRes = await app.request(
    '/api/squad/presentation/rank',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${captainA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        scores: { overall: 10 },
        feedback: 'We are the best',
      }),
    },
    mockEnv
  );
  assert.equal(selfVoteRes.status, 403);
  const selfVoteData = await selfVoteRes.json();
  assert.ok(selfVoteData.error.includes('cannot rank your own squad'));

  // 8. Captain Beta casts ballot (Score: 9/10)
  const betaVote1 = await app.request(
    '/api/squad/presentation/rank',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${captainB.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        scores: { overall: 9 },
        feedback: 'Great latency control on mesh!',
      }),
    },
    mockEnv
  );
  assert.equal(betaVote1.status, 200);
  const betaVote1Data = await betaVote1.json();
  assert.equal(betaVote1Data.success, true);
  assert.equal(betaVote1Data.totalScore, 9);

  // 9. Member Beta Two casts separate ballot (1 ballot per participant! Score: 8/10)
  const betaVote2 = await app.request(
    '/api/squad/presentation/rank',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${memberB2.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        scores: { overall: 8 },
        feedback: 'Good architecture.',
      }),
    },
    mockEnv
  );
  assert.equal(betaVote2.status, 200);
  const betaVote2Data = await betaVote2.json();
  assert.equal(betaVote2Data.success, true);
  assert.equal(betaVote2Data.totalScore, 8);

  // 10. Results are EMBARGOED: Squad queries /results -> published is false
  const resultsBeforePublish = await app.request(
    '/api/squad/presentation/results',
    { headers: { Authorization: `Bearer ${captainB.token}` } },
    mockEnv
  );
  assert.equal(resultsBeforePublish.status, 200);
  const resultsBeforeData = await resultsBeforePublish.json();
  assert.equal(resultsBeforeData.published, false);
  assert.deepEqual(resultsBeforeData.results, []);

  // 11. Admin monitors live turnout in admin overview
  const adminOverviewRes = await app.request(
    '/api/admin/presentation',
    { headers: { Authorization: `Bearer ${adminToken}` } },
    mockEnv
  );
  assert.equal(adminOverviewRes.status, 200);
  const adminOverview = await adminOverviewRes.json();
  assert.equal(adminOverview.currentStats.ballotCount, 2);
  assert.equal(adminOverview.currentStats.averageScore, 8.5); // (9 + 8) / 2

  // 12. Admin publishes final presentation scores
  const publishRes = await app.request(
    '/api/admin/presentation/publish',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ published: true }),
    },
    mockEnv
  );
  assert.equal(publishRes.status, 200);

  // 13. Squad views published results: Final Score revealed with ZERO voter identities
  const publishedSquadRes = await app.request(
    '/api/squad/presentation/results',
    { headers: { Authorization: `Bearer ${captainB.token}` } },
    mockEnv
  );
  assert.equal(publishedSquadRes.status, 200);
  const publishedData = await publishedSquadRes.json();
  assert.equal(publishedData.published, true);
  assert.equal(publishedData.results.length, 1);
  const topTeam = publishedData.results[0];
  assert.equal(topTeam.teamName, 'Alpha Drones');
  assert.equal(topTeam.finalScore, 8.5);
  assert.equal(topTeam.ballotCount, 2);

  // Critical Security Check: Ensure NO voter identifiers leaked in results
  assert.equal(topTeam.ranking_user_id, undefined);
  assert.equal(topTeam.ranking_team_id, undefined);
  assert.equal(topTeam.voterName, undefined);
  assert.equal(topTeam.voterEmail, undefined);
});

test('Multi-Venue & Multi-Stage Jury: Stage Creation, Judge Assignment, and Master Scoresheet Export', async () => {
  const adminToken = mockEnv.ADMIN_API_TOKEN;
  const db = new DatabaseService(mockEnv);

  // 1. Register two judges
  const judge1 = await registerTestUser(`judge_1_${Date.now()}@vayuthon.org`, 'judge', 'Dr. Sarah Connor');
  const judge2 = await registerTestUser(`judge_2_${Date.now()}@vayuthon.org`, 'judge', 'Vikram Patel');

  // 2. Admin creates a new venue stage
  const createStageRes = await app.request(
    '/api/admin/stages',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Stage Charlie',
        venueName: 'Aero Lab 101',
        trackTheme: 'Autonomous Flight',
        displayOrder: 3,
      }),
    },
    mockEnv
  );
  assert.equal(createStageRes.status, 201);
  const { stage: createdStage } = await createStageRes.json();
  assert.equal(createdStage.name, 'Stage Charlie');

  // 3. Admin assigns judges to Stage Charlie
  const updateStageRes = await app.request(
    `/api/admin/stages/${createdStage.id}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        judgeIds: [judge1.user.id, judge2.user.id],
      }),
    },
    mockEnv
  );
  assert.equal(updateStageRes.status, 200);

  // 4. Verify stage list returns assigned judges
  const listStagesRes = await app.request(
    '/api/admin/stages',
    { headers: { Authorization: `Bearer ${adminToken}` } },
    mockEnv
  );
  assert.equal(listStagesRes.status, 200);
  const { stages } = await listStagesRes.json();
  const charlie = stages.find((s) => s.id === createdStage.id);
  assert.ok(charlie);
  assert.equal(charlie.stage_judges.length, 2);

  // 5. Judge checks stage assignment
  const judgeContext = await db.getJudgeStageAssignment(judge1.user.id, '2026');
  assert.equal(judgeContext.assignedStages.length, 1);
  assert.equal(judgeContext.assignedStages[0].name, 'Stage Charlie');

  // 6. Admin queries Master Score Sheet (raw metrics ready for future award calculations)
  const masterRes = await app.request(
    '/api/admin/presentation/master-scoresheet',
    { headers: { Authorization: `Bearer ${adminToken}` } },
    mockEnv
  );
  assert.equal(masterRes.status, 200);
  const masterData = await masterRes.json();
  assert.ok(Array.isArray(masterData.stages));
  assert.ok(Array.isArray(masterData.masterSheet));
});

test('a ballot tied to the previous presenter is not saved for the current presenter', async () => {
  const { PresentationsService } = await import('../src/services/database/presentations.ts');
  const service = new PresentationsService({ assertCanExecute() {} }, {
    getEventConfig: async () => ({ presentation_ranking_enabled: true, presenting_team_id: 'current-presenter' }),
    getTeamForUser: async () => assert.fail('A stale ballot should be rejected before preparing a write'),
  });
  await assert.rejects(service.submitParticipantPresentationRanking({
    editionSlug: '2026', userId: 'test-user', userEmail: 'test@example.test',
    presentingTeamId: 'previous-presenter', scores: { overall: 7 },
  }), /The presentation changed/);
});
