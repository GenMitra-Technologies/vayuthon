import { requiredConsents, consentTestSalt } from './fixtures/dpdp.mjs';
import { seedRoundFixture } from './helpers/jury-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { DatabaseService } from '../src/services/supabase.ts';
import {
  computeGlobalLeaderboard,
  computeJudgeCalibrationEffects,
  assignJudgesToSquads,
} from '../src/services/scoring-engine.ts';
import { SubmitEvaluationInputSchema } from '../src/types/index.ts';
import { authRouter } from '../src/routes/auth.ts';
import { squadRouter } from '../src/routes/squad.ts';
import { adminRouter } from '../src/routes/admin.ts';
import { judgeRouter } from '../src/routes/judge.ts';
import { contentRouter } from '../src/routes/content.ts';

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
app.route('/api/content', contentRouter);

test('VAYUTHON V2: Final Scoring Integrity, Calibration & Data Isolation Suite', async (t) => {
  const db = new DatabaseService(mockEnv);
  const adminToken = mockEnv.ADMIN_API_TOKEN;

  // ==========================================================================
  // Section 1: Evaluation Completeness & Schema Integrity
  // ==========================================================================
  await t.test('1. Evaluation Completeness: Missing Criteria, Invalid Scores, Partial Drafts & Overwrite Protection', async () => {
    // 1.1 Missing criteria cannot silently default to 0 for submission
    const missingInno = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreTechnicalDepth: 20,
      scoreLiveDemo: 20,
      scoreImpact: 20,
      feedbackStrengths: 'Great vision model',
      feedbackImprovements: 'High compute usage',
      feedbackNextSteps: 'Optimize quantization',
    });
    assert.equal(missingInno.success, false, 'Missing scoreInnovation on submission must fail validation');
    assert.ok(missingInno.error.issues.some((e) => e.path.includes('scoreInnovation')));

    const missingTech = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 20,
      scoreLiveDemo: 20,
      scoreImpact: 20,
      feedbackStrengths: 'Great vision model',
      feedbackImprovements: 'High compute usage',
      feedbackNextSteps: 'Optimize quantization',
    });
    assert.equal(missingTech.success, false, 'Missing technical depth on submission must fail validation');

    const missingImpact = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 20,
      scoreTechnicalDepth: 20,
      scoreLiveDemo: 20,
      feedbackStrengths: 'Great vision model',
      feedbackImprovements: 'High compute usage',
      feedbackNextSteps: 'Optimize quantization',
    });
    assert.equal(missingImpact.success, false, 'Missing scoreImpact on submission must fail validation');

    const missingDemo = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 20,
      scoreTechnicalDepth: 20,
      scoreImpact: 20,
      feedbackStrengths: 'Great vision model',
      feedbackImprovements: 'High compute usage',
      feedbackNextSteps: 'Optimize quantization',
    });
    assert.equal(missingDemo.success, false, 'Missing live demo on submission must fail validation');

    // 1.2 Out of bounds scores (<0 or >25) rejected
    const negativeScore = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: -1,
      scoreTechnicalDepth: 20,
      scoreLiveDemo: 20,
      scoreImpact: 20,
      feedbackStrengths: 'Valid text note',
      feedbackImprovements: 'Valid text note',
      feedbackNextSteps: 'Valid text note',
    });
    assert.equal(negativeScore.success, false, 'Negative scores must fail validation');

    const overflowScore = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 26,
      scoreTechnicalDepth: 20,
      scoreLiveDemo: 20,
      scoreImpact: 20,
      feedbackStrengths: 'Valid text note',
      feedbackImprovements: 'Valid text note',
      feedbackNextSteps: 'Valid text note',
    });
    assert.equal(overflowScore.success, false, 'Scores > 25 must fail validation');

    // 1.3 Missing/short feedback (<5 chars) rejected on submission
    const shortFeedback = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 20,
      scoreTechnicalDepth: 20,
      scoreLiveDemo: 20,
      scoreImpact: 20,
      feedbackStrengths: 'OK', // 2 chars
      feedbackImprovements: 'Valid feedback note',
      feedbackNextSteps: 'Valid feedback note',
    });
    assert.equal(shortFeedback.success, false, 'Feedback < 5 chars must fail validation');

    // 1.4 Valid partial draft saving: allowed with incomplete criteria and notes
    const validDraftParse = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'draft',
      scoreInnovation: 22,
      feedbackStrengths: 'Working on perception pipeline',
    });
    assert.equal(validDraftParse.success, true, 'Partial draft scorecard must parse successfully');
    assert.equal(validDraftParse.data.scoreInnovation, 22);
    assert.equal(validDraftParse.data.scoreFeasibility, undefined, 'Missing score must remain undefined in draft, not silently become 0');

    // 1.5 Valid complete submission passes
    const validSubParse = SubmitEvaluationInputSchema.safeParse({
      roundId: '11111111-1111-4111-8111-111111111111',
      teamId: 'squad-1',
      status: 'submitted',
      scoreInnovation: 22,
      scoreTechnicalDepth: 23,
      scoreLiveDemo: 24,
      scoreImpact: 21,
      feedbackStrengths: 'Strong real-time SLAM implementation',
      feedbackImprovements: 'Thermal throttling under max propeller load',
      feedbackNextSteps: 'Transition to dual cooling duct setup',
    });
    assert.equal(validSubParse.success, true, 'Complete valid scorecard must parse successfully');
    assert.equal(validSubParse.data.scoreInnovation, 22);
    assert.equal(validSubParse.data.scoreFeasibility, 23);
    assert.equal(validSubParse.data.scorePresentation, 24);
    assert.equal(validSubParse.data.scoreImpact, 21);
  });

  // ==========================================================================
  // Section 2: Controlled Cross-Panel Calibration Tests
  // ==========================================================================
  await t.test('2. Cross-Panel Calibration: Controlled Strict vs Generous Judges, Anchor Normalization & Rank Changes', () => {
    // Scenario Setup:
    // Anchor Squad (team-anchor): Evaluated by both Judge Harsh (j-harsh) and Judge Kind (j-kind).
    //   j-harsh gives 60.0 (Innovation 15, Tech 15, Demo 15, Impact 15)
    //   j-kind gives 80.0 (Innovation 20, Tech 20, Demo 20, Impact 20)
    //   Anchor squad mean = 70.0.
    // Squad B (team-harsh-only): Evaluated ONLY by j-harsh. Raw score = 75.0.
    // Squad C (team-kind-only): Evaluated ONLY by j-kind. Raw score = 78.0.
    //
    // Under raw scores:
    //   Squad C (78.0) > Squad B (75.0)
    //
    // Severity Analysis:
    //   j-harsh evaluated team-anchor (60.0 vs mean 70.0 -> dev = -10.0)
    //   j-kind evaluated team-anchor (80.0 vs mean 70.0 -> dev = +10.0)
    //   j-harsh is 10 points STRICTER than average.
    //   j-kind is 10 points MORE GENEROUS than average.
    //
    // After calibration:
    //   Squad B's evaluation by j-harsh should be adjusted upward.
    //   Squad C's evaluation by j-kind should be adjusted downward.
    //   Squad B should overtake Squad C!

    const evaluations = [
      // Anchor Squad evaluated by 3 judges (to test > 2 judge panel connectivity)
      {
        id: 'ev-0',
        teamId: 'team-anchor',
        judgeId: 'j-neutral',
        status: 'submitted',
        scoreInnovation: 17,
        scoreFeasibility: 18,
        scorePresentation: 17,
        scoreImpact: 18,
        totalScore: 70,
      },
      {
        id: 'ev-1',
        teamId: 'team-anchor',
        judgeId: 'j-harsh',
        status: 'submitted',
        scoreInnovation: 15,
        scoreFeasibility: 15,
        scorePresentation: 15,
        scoreImpact: 15,
        totalScore: 60,
      },
      {
        id: 'ev-2',
        teamId: 'team-anchor',
        judgeId: 'j-kind',
        status: 'submitted',
        scoreInnovation: 20,
        scoreFeasibility: 20,
        scorePresentation: 20,
        scoreImpact: 20,
        totalScore: 80,
      },
      // Squad B evaluated by harsh judge
      {
        id: 'ev-3',
        teamId: 'team-b',
        judgeId: 'j-harsh',
        status: 'submitted',
        scoreInnovation: 18,
        scoreFeasibility: 19,
        scorePresentation: 19,
        scoreImpact: 19,
        totalScore: 75,
      },
      // Squad C evaluated by generous judge
      {
        id: 'ev-4',
        teamId: 'team-c',
        judgeId: 'j-kind',
        status: 'submitted',
        scoreInnovation: 20,
        scoreFeasibility: 20,
        scorePresentation: 19,
        scoreImpact: 19,
        totalScore: 78,
      },
    ];

    const squads = [
      { id: 'team-anchor', teamName: 'Anchor Squad', status: 'confirmed', domainTags: ['ai'] },
      { id: 'team-b', teamName: 'Squad B (Harsh Judge Cohort)', status: 'confirmed', domainTags: ['ai'] },
      { id: 'team-c', teamName: 'Squad C (Kind Judge Cohort)', status: 'confirmed', domainTags: ['ai'] },
    ];

    // Compute judge effects
    const { judgeEffects, adjustedSquadScores } = computeJudgeCalibrationEffects(evaluations);

    // Verify judge effects
    assert.ok(judgeEffects['j-harsh'].adjustedDeviation < 0, 'Harsh judge must have negative severity deviation');
    assert.ok(judgeEffects['j-kind'].adjustedDeviation > 0, 'Kind judge must have positive severity deviation');

    // Verify adjusted squad scores
    assert.ok(
      adjustedSquadScores['team-b'].adjustedScore > adjustedSquadScores['team-b'].rawScore,
      'Squad B evaluated by harsh judge must be adjusted upward'
    );
    assert.ok(
      adjustedSquadScores['team-c'].adjustedScore < adjustedSquadScores['team-c'].rawScore,
      'Squad C evaluated by kind judge must be adjusted downward'
    );

    // Verify rank reversal
    assert.ok(
      adjustedSquadScores['team-b'].adjustedScore > adjustedSquadScores['team-c'].adjustedScore,
      `Squad B (${adjustedSquadScores['team-b'].adjustedScore}) must overtake Squad C (${adjustedSquadScores['team-c'].adjustedScore}) after calibration!`
    );

    // Verify uncalibrated vs calibrated leaderboard behavior
    const rawLeaderboard = computeGlobalLeaderboard(squads, evaluations, [], '2026', 1, [], {
      scoringPolicy: 'raw_common_rubric_mean',
      calibrationPolicyApproved: false,
    });
    // In raw leaderboard: team-c is rank 1, team-b is rank 2
    assert.equal(rawLeaderboard.leaderboard[0].teamId, 'team-c', 'Raw leaderboard ranks team-c first');
    assert.equal(rawLeaderboard.leaderboard[1].teamId, 'team-b', 'Raw leaderboard ranks team-b second');
    assert.equal(rawLeaderboard.calibration.status, 'RAW_SCORE_WITH_OVERLAP_DIAGNOSTIC');
    assert.equal(rawLeaderboard.calibration.isReliable, false, 'Raw score leaderboard is not reliable for podium without policy approval');
    assert.ok(
      rawLeaderboard.readinessForPodiumLock.blockers.some((b) => b.includes('Calibration requirements unmet')),
      'Unapproved calibration policy must block official podium lock'
    );

    // In calibrated leaderboard: team-b is rank 1, team-c is rank 2
    const calLeaderboard = computeGlobalLeaderboard(squads, evaluations, [], '2026', 1, [], {
      scoringPolicy: 'calibrated_jury_severity_adjusted',
    });
    assert.equal(calLeaderboard.leaderboard[0].teamId, 'team-b', 'Calibrated leaderboard ranks team-b first');
    assert.equal(calLeaderboard.leaderboard[1].teamId, 'team-c', 'Calibrated leaderboard ranks team-c second');
    assert.equal(calLeaderboard.calibration.status, 'CALIBRATED');
    assert.equal(calLeaderboard.calibration.isReliable, true);

    // Verify determinism: repeating the exact calculation gives identical output
    const calLeaderboardRepeat = computeGlobalLeaderboard(squads, evaluations, [], '2026', 1, [], {
      scoringPolicy: 'calibrated_jury_severity_adjusted',
    });
    assert.deepEqual(
      calLeaderboard.leaderboard.map((e) => ({ teamId: e.teamId, score: e.finalJuryScore })),
      calLeaderboardRepeat.leaderboard.map((e) => ({ teamId: e.teamId, score: e.finalJuryScore })),
      'Calibration engine must produce 100% deterministic outputs'
    );
  });

  // ==========================================================================
  // Section 3: Generalist Fallback Rules & Podium Readiness
  // ==========================================================================
  await t.test('3. Generalist Fallback Policy: Domain Matching, Fallback Identification & Approval Gating', () => {
    const squads = [
      { id: 'sq-embedded', teamName: 'Embedded Squad', status: 'confirmed', domainTags: ['embedded', 'iot'] },
      { id: 'sq-ai', teamName: 'AI Squad', status: 'confirmed', domainTags: ['ai', 'robotics'] },
    ];

    const judges = [
      { id: 'j-ai-1', email: 'j1@example.com', fullName: 'Dr. AI One', consents: requiredConsents, expertiseDomains: ['ai'] },
      { id: 'j-ai-2', email: 'j2@example.com', fullName: 'Dr. AI Two', consents: requiredConsents, expertiseDomains: ['ai'] },
      { id: 'j-iot-1', email: 'j3@example.com', fullName: 'Dr. IoT', consents: requiredConsents, expertiseDomains: ['embedded'] },
    ];

    // Assign judges: Embedded Squad needs 2 judges, but only 1 IoT judge is available.
    // Generalist fallback will assign an AI judge to Embedded Squad.
    const assignResult = assignJudgesToSquads(squads, judges, [], {
      minJudgesPerSquad: 2,
      allowGeneralistFallback: true,
    });

    const embeddedAssignments = assignResult.assignments.filter((a) => a.teamId === 'sq-embedded');
    assert.equal(embeddedAssignments.length, 2);
    const expertAssigned = embeddedAssignments.find((a) => a.isExpertMatch);
    const fallbackAssigned = embeddedAssignments.find((a) => a.isFallback);
    assert.ok(expertAssigned, 'Must include domain expert match');
    assert.ok(fallbackAssigned, 'Must include generalist fallback');
    assert.ok(fallbackAssigned.fallbackReason.includes('Generalist fallback assigned'));

    // Now evaluate Embedded Squad: 1 expert evaluation + 1 fallback evaluation
    const evals = [
      {
        id: 'ev-emb-1',
        teamId: 'sq-embedded',
        judgeId: expertAssigned.judgeId,
        status: 'submitted',
        scoreInnovation: 24,
        scoreFeasibility: 24,
        scorePresentation: 24,
        scoreImpact: 24,
        totalScore: 96,
      },
      {
        id: 'ev-emb-2',
        teamId: 'sq-embedded',
        judgeId: fallbackAssigned.judgeId,
        status: 'submitted',
        scoreInnovation: 23,
        scoreFeasibility: 23,
        scorePresentation: 23,
        scoreImpact: 23,
        totalScore: 92,
      },
    ];

    // Case A: Organizer has NOT approved fallback evaluations to count toward minimum reviews
    const unapprovedResult = computeGlobalLeaderboard(squads, evals, [], '2026', 2, judges, {
      allowFallbackReviewsToQualify: false,
      calibrationPolicyApproved: true,
    });
    const unapprovedEntry = unapprovedResult.leaderboard.find((e) => e.teamId === 'sq-embedded');
    assert.equal(unapprovedEntry.expertReviewsCount, 1);
    assert.equal(unapprovedEntry.fallbackReviewsCount, 1);
    assert.equal(unapprovedEntry.isEligibleForPodium, false, 'Fallback review must not qualify squad without organizer approval');
    assert.ok(
      unapprovedEntry.warnings.some((w) => w.includes('Fallback evaluations require explicit organizer policy approval')),
      'Must contain explicit warning about unapproved fallback review'
    );
    assert.ok(
      unapprovedResult.readinessForPodiumLock.blockers.some((b) => b.includes('relies on 1 generalist fallback review')),
      'Unapproved fallback review in top 3 must block official podium lock'
    );

    // Case B: Organizer has explicitly authorized fallback evaluations to count
    const approvedResult = computeGlobalLeaderboard(squads, evals, [], '2026', 2, judges, {
      allowFallbackReviewsToQualify: true,
      calibrationPolicyApproved: true,
    });
    const approvedEntry = approvedResult.leaderboard.find((e) => e.teamId === 'sq-embedded');
    assert.equal(approvedEntry.isEligibleForPodium, true, 'Fallback review must qualify squad when organizer authorization is active');
    assert.ok(
      approvedEntry.warnings.some((w) => w.includes('permitted under organizer authorization')),
      'Must record auditable authorization in warnings'
    );
  });

  // ==========================================================================
  // Section 4: Podium Snapshot Data Isolation & Public API Exposure
  // ==========================================================================
  await t.test('4. Data Isolation: Public Official Results API & Confidential Snapshot Protection', async () => {
    // 4.1 Before results publication, GET /api/content/results returns unpublished message
    await db.updateConfig('2026', { status: 'FINAL_JURY' });
    const prePubRes = await app.request('/api/content/results', {}, mockEnv);
    assert.equal(prePubRes.status, 200);
    const prePubData = await prePubRes.json();
    assert.equal(prePubData.isPublished, false);
    assert.equal(prePubData.winners.length, 0);

    // 4.2 Lock podium and publish results
    // Setup 3 confirmed teams and prizes
    const cap1 = await db.signUpUser({ email: `cap1_isol_${Date.now()}@test.com`, password: 'pw', fullName: 'Cap 1', consents: requiredConsents, role: 'captain' });
    const cap2 = await db.signUpUser({ email: `cap2_isol_${Date.now()}@test.com`, password: 'pw', fullName: 'Cap 2', consents: requiredConsents, role: 'captain' });
    const cap3 = await db.signUpUser({ email: `cap3_isol_${Date.now()}@test.com`, password: 'pw', fullName: 'Cap 3', consents: requiredConsents, role: 'captain' });

    const t1Res = await db.createTeamAtomic({
      editionSlug: '2026',
      teamName: 'Alpha Flyers',
      problemStatement: 'Autonomous UAV Drone System',
      solutionMedium: 'hardware',
      captainName: 'Cap 1',
      captainEmail: cap1.user.email,
      captainPhone: '9876543210',
      captainConsent: true, consents: requiredConsents,
      provider: 'free_exemption',
      fee: 0,
      orderId: null,
      participants: [{ name: 'Cap 1', email: cap1.user.email, isCaptain: true }],
    });
    const t2Res = await db.createTeamAtomic({
      editionSlug: '2026',
      teamName: 'Beta Gliders',
      problemStatement: 'Autonomous UAV Drone System',
      solutionMedium: 'software',
      captainName: 'Cap 2',
      captainEmail: cap2.user.email,
      captainPhone: '9876543210',
      captainConsent: true, consents: requiredConsents,
      provider: 'free_exemption',
      fee: 0,
      orderId: null,
      participants: [{ name: 'Cap 2', email: cap2.user.email, isCaptain: true }],
    });
    const t3Res = await db.createTeamAtomic({
      editionSlug: '2026',
      teamName: 'Gamma Hover',
      problemStatement: 'Autonomous UAV Drone System',
      solutionMedium: 'hybrid',
      captainName: 'Cap 3',
      captainEmail: cap3.user.email,
      captainPhone: '9876543210',
      captainConsent: true, consents: requiredConsents,
      provider: 'free_exemption',
      fee: 0,
      orderId: null,
      participants: [{ name: 'Cap 3', email: cap3.user.email, isCaptain: true }],
    });

    const t1 = { id: t1Res.team_id, teamName: 'Alpha Flyers' };
    const t2 = { id: t2Res.team_id, teamName: 'Beta Gliders' };
    const t3 = { id: t3Res.team_id, teamName: 'Gamma Hover' };

    // Submit 2 evaluations each
    const judge1 = await db.signUpUser({ email: `j_isol_1_${Date.now()}@test.com`, password: 'pw', fullName: 'Judge 1', consents: requiredConsents, role: 'judge', expertiseDomains: ['drone'] });
    const judge2 = await db.signUpUser({ email: `j_isol_2_${Date.now()}@test.com`, password: 'pw', fullName: 'Judge 2', consents: requiredConsents, role: 'judge', expertiseDomains: ['drone'] });
    await db.assignStaffToTeam(t1.id, judge1.user.id, 'jury');
    await db.assignStaffToTeam(t1.id, judge2.user.id, 'jury');
    await db.assignStaffToTeam(t2.id, judge1.user.id, 'jury');
    await db.assignStaffToTeam(t2.id, judge2.user.id, 'jury');
    await db.assignStaffToTeam(t3.id, judge1.user.id, 'jury');
    await db.assignStaffToTeam(t3.id, judge2.user.id, 'jury');

    const round = await seedRoundFixture(db,{ kind:'final',teamIds:[t1.id,t2.id,t3.id],judgeIds:[judge1.user.id,judge2.user.id] });
    for (const [tRec, s1, s2] of [[t1, 24, 25], [t2, 22, 23], [t3, 20, 21]]) {
      await db.submitEvaluation(judge1.user.id, '2026', {
        roundId: round.id,
        teamId: tRec.id,
        status: 'submitted',
        scoreInnovation: s1,
        scoreFeasibility: s1,
        scorePresentation: s1,
        scoreImpact: s1,
        feedbackStrengths: 'Excellent system architecture.',
        feedbackImprovements: 'Refine motor efficiency.',
        feedbackNextSteps: 'Field testing required.',
        notesPrivate: 'Confidential judge assessment: possible IP overlap with commercial drone.',
      });
      await db.submitEvaluation(judge2.user.id, '2026', {
        roundId: round.id,
        teamId: tRec.id,
        status: 'submitted',
        scoreInnovation: s2,
        scoreFeasibility: s2,
        scorePresentation: s2,
        scoreImpact: s2,
        feedbackStrengths: 'Outstanding live hardware demo.',
        feedbackImprovements: 'Reduce overall airframe weight.',
        feedbackNextSteps: 'Investigate carbon fiber composites.',
        notesPrivate: 'Judge private note: impressive flight time.',
      });
    }

    // Enable organizer policies for podium lock
    await db.updateConfig('2026', {
      calibration_policy_approved: true,
      allow_fallback_reviews_to_qualify: true,
    });

    await db.juryAction('2026','system_admin','close',{kind:'final',reason:'Shared panel completed all final reviews.'});
    // Lock podium
    const lock = await db.lockPodiumWinners('admin-user-id', '2026', {
      decisionReason: 'Confirm verified final scores.',
      confirmedWinners: [
        { teamId: t1.id, rank: 1, prizeId: 'prz-1' },
        { teamId: t2.id, rank: 2, prizeId: 'prz-2' },
        { teamId: t3.id, rank: 3, prizeId: 'prz-3' },
      ],
    });
    assert.ok(lock.id);

    // Publish official results
    await db.publishOfficialResults('admin-user-id', '2026');
    const pubConfig = await db.getEventConfig('2026');
    assert.equal(pubConfig.status, 'RESULTS_PUBLISHED');

    // 4.3 Query public results endpoint
    const pubRes = await app.request('/api/content/results', {}, mockEnv);
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    assert.equal(pubData.isPublished, true);
    assert.equal(pubData.winners.length, 3);

    const winner1 = pubData.winners[0];
    assert.equal(winner1.rank, 1);
    assert.equal(winner1.teamName, 'Alpha Flyers');
    assert.equal(winner1.solutionMedium, 'hardware');
    assert.ok(winner1.prize);
    assert.equal(winner1.prize.rankOrTitle, '1st Place Champion');

    // CRITICAL: Ensure NO confidential information is leaked in public results
    const pubString = JSON.stringify(pubData);
    assert.equal(pubString.includes('Confidential judge assessment'), false, 'Public results must never leak private judge comments');
    assert.equal(pubString.includes('judge_id'), false, 'Public results must never leak judge IDs');
    assert.equal(pubString.includes('calibration_diagnostics'), false, 'Public results must never leak internal calibration diagnostics');
    assert.equal(pubString.includes('crossPanelOverlapRatio'), false, 'Public results must never leak calibration overlap ratio');
    assert.equal(pubString.includes('locked_by'), false, 'Public results must never leak admin actor IDs');
  });
});
