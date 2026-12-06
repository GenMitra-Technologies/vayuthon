import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService, mockStorage } from '../src/services/supabase.ts';
import { ReminderService } from '../src/services/reminder-service.ts';
import {
  generateSquadReferralCode,
  generateAmbassadorCode,
  buildReferralLink,
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
  calculateMilestones,
  detectSuspiciousPatterns,
} from '../../shared/referrals.ts';
import { referralsRouter } from '../src/routes/referrals.ts';
import { ambassadorsRouter } from '../src/routes/ambassadors.ts';
import { adminRouter } from '../src/routes/admin.ts';
import { squadRouter } from '../src/routes/squad.ts';

const testEnv = {
  ENVIRONMENT: 'test',
  EDITION_SLUG: '2026',
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  CONSENT_HASH_SALT: 'test-consent-salt',
  PUBLIC_SITE_URL: 'https://vayuthon.genmitra.com',
  ADMIN_API_TOKEN: 'super_secret_admin_token_2026_xyz',
};

test.beforeEach(() => {
  mockStorage.teams = [];
  mockStorage.participants = [];
  mockStorage.payments = [];
  mockStorage.ambassadors = [];
  mockStorage.users = [];
  mockStorage.profiles = [];
  mockStorage.staffRoleGrants = new Map();
  mockStorage.staffRoleGrantAudit = [];
  mockStorage.ambassadorAuthAudit = [];
  mockStorage.ambassadorPasswordResetRequests = new Map();
  mockStorage.ambassadorMilestoneEvents = [];
  mockStorage.referralExclusions = [];
  mockStorage.referralLeaderboardSnapshots = [];
  mockStorage.sentEmails = [];
  mockStorage.config.status = 'REGISTRATION_OPEN';
  mockStorage.config.public_checkout_enabled = true;
  mockStorage.config.referrals_enabled = true;
  mockStorage.config.referrals_contest_end_at = null;
  mockStorage.config.referrals_milestone_thresholds = [5, 10, 20];
  mockStorage.config.referrals_top_squad_threshold = 3;
  mockStorage.config.public_top_referring_squads_enabled = false;
  mockStorage.config.ambassador_application_ack_enabled = true;
  mockStorage.config.ambassador_milestone_emails_enabled = true;
  mockStorage.config.ambassador_self_service_password_reset_enabled = false;
  mockStorage.config.squad_registration_limit = null;
  mockStorage.config.registration_fee = 999.0;
  mockStorage.config.enabled_payment_gateways = ['razorpay', 'cashfree'];
});

test('Part 1: Every squad gets a unique referral code and link at registration', async () => {
  const db = new DatabaseService(testEnv);

  const squad1 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Alpha Builders',
    problemStatement: 'Smart IoT Grid',
    solutionMedium: 'hardware',
    captainName: 'Aarav Patel',
    captainEmail: 'aarav@example.com',
    captainPhone: '9876543210',
    captainConsent: true,
    fee: 999,
    orderId: 'order_squad_1',
    provider: 'razorpay',
    participants: [
      {
        name: 'Aarav Patel',
        email: 'aarav@example.com',
        phone: '9876543210',
        college: 'Chalapathi Institute',
        degree: 'B.Tech',
        isCaptain: true,
      },
    ],
  });

  const squad2 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Beta Builders',
    problemStatement: 'Autonomous UAV Delivery',
    solutionMedium: 'software',
    captainName: 'Bhavna Sharma',
    captainEmail: 'bhavna@example.com',
    captainPhone: '9876543211',
    captainConsent: true,
    fee: 999,
    orderId: 'order_squad_2',
    provider: 'cashfree',
    participants: [
      {
        name: 'Bhavna Sharma',
        email: 'bhavna@example.com',
        phone: '9876543211',
        college: 'Chalapathi Institute',
        degree: 'B.Tech',
        isCaptain: true,
      },
    ],
  });

  const team1 = mockStorage.teams.find((t) => t.id === squad1.team_id);
  const team2 = mockStorage.teams.find((t) => t.id === squad2.team_id);

  assert.ok(team1.referral_code, 'Squad 1 must have referral code');
  assert.ok(team1.referral_code.startsWith('SQ-'), 'Squad referral code starts with SQ-');
  assert.ok(team2.referral_code, 'Squad 2 must have referral code');
  assert.notEqual(team1.referral_code, team2.referral_code, 'Referral codes must be unique');

  const stats = await db.getSquadReferralStats(squad1.team_id, '2026');
  assert.equal(stats.referralCode, team1.referral_code);
  assert.ok(stats.referralLink.includes(`?ref=${team1.referral_code}`));
  assert.equal(stats.paidReferralCount, 0);

  // WhatsApp share message verification
  const waMsg = buildWhatsAppShareMessage(stats.referralLink);
  assert.ok(waMsg.includes('VAYUTHON 2026'));
  assert.ok(waMsg.includes('19-20 Dec 2026'));
  assert.ok(waMsg.includes('Team Pass ₹499 per team or Team Pass + Meals ₹1,199 per team'));
  assert.ok(waMsg.includes(stats.referralLink));

  const waUrl = buildWhatsAppShareUrl(stats.referralLink);
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
});

test('Part 1 & Attribution: Attribution from referral code and silent invalid handling', async () => {
  const db = new DatabaseService(testEnv);

  // Register referrer squad
  const referrerSquad = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Referrer Squad',
    problemStatement: 'AI Rover',
    solutionMedium: 'hybrid',
    captainName: 'Rohan Kumar',
    captainEmail: 'rohan@example.com',
    captainPhone: '9876500001',
    captainConsent: true,
    fee: 999,
    orderId: 'order_ref_squad',
    provider: 'razorpay',
    participants: [{ name: 'Rohan Kumar', email: 'rohan@example.com', phone: '9876500001', isCaptain: true }],
  });
  const referrerTeam = mockStorage.teams.find((t) => t.id === referrerSquad.team_id);
  const validCode = referrerTeam.referral_code;

  // 1. Squad registering with invalid code (must be ignored silently)
  const invalidReferred = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Invalid Code Squad',
    problemStatement: 'Solar tracker',
    solutionMedium: 'hardware',
    captainName: 'Ishaan Verma',
    captainEmail: 'ishaan@example.com',
    captainPhone: '9876500002',
    captainConsent: true,
    referralCode: 'NON-EXISTENT-CODE',
    fee: 999,
    orderId: 'order_invalid_code',
    provider: 'razorpay',
    participants: [{ name: 'Ishaan Verma', email: 'ishaan@example.com', phone: '9876500002', isCaptain: true }],
  });
  const invalidTeam = mockStorage.teams.find((t) => t.id === invalidReferred.team_id);
  assert.equal(invalidTeam.referred_by_code, null, 'Invalid referral code must be ignored silently');
  assert.equal(invalidTeam.referrer_type, null);

  // 2. Squad registering with self-referral (same captain email/phone)
  const selfReferred = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Self Referred Squad',
    problemStatement: 'Drone swarm',
    solutionMedium: 'software',
    captainName: 'Rohan Kumar Clone',
    captainEmail: 'rohan@example.com', // same email
    captainPhone: '9876500001', // same phone
    captainConsent: true,
    referralCode: validCode,
    fee: 999,
    orderId: 'order_self_ref',
    provider: 'razorpay',
    participants: [{ name: 'Rohan Kumar Clone', email: 'rohan@example.com', phone: '9876500001', isCaptain: true }],
  }).catch(() => null);
  // Even if email uniqueness blocks duplicate, test phone check:
  const selfReferredByPhone = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Self Referred Phone Squad',
    problemStatement: 'Drone swarm 2',
    solutionMedium: 'software',
    captainName: 'Rohan Kumar Different Email',
    captainEmail: 'rohan2@example.com',
    captainPhone: '9876500001', // same phone
    captainConsent: true,
    referralCode: validCode,
    fee: 999,
    orderId: 'order_self_ref_phone',
    provider: 'razorpay',
    participants: [{ name: 'Rohan Kumar Different Email', email: 'rohan2@example.com', phone: '9876500001', isCaptain: true }],
  });
  const selfTeamPhone = mockStorage.teams.find((t) => t.id === selfReferredByPhone.team_id);
  assert.equal(selfTeamPhone.referred_by_code, null, 'Self-referral matching captain phone must be ignored silently');

  // 3. Legitimate referred squad
  const legitReferred = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Legitimate Referred Squad',
    problemStatement: 'Edge computer vision',
    solutionMedium: 'software',
    captainName: 'Kavya Reddy',
    captainEmail: 'kavya@example.com',
    captainPhone: '9876599999',
    captainConsent: true,
    referralCode: validCode,
    fee: 999,
    orderId: 'order_legit_ref',
    provider: 'razorpay',
    participants: [{ name: 'Kavya Reddy', email: 'kavya@example.com', phone: '9876599999', isCaptain: true }],
  });
  const legitTeam = mockStorage.teams.find((t) => t.id === legitReferred.team_id);
  assert.equal(legitTeam.referred_by_code, validCode);
  assert.equal(legitTeam.referrer_type, 'squad');
  assert.equal(legitTeam.referrer_id, referrerTeam.id);
  assert.ok(legitTeam.referred_at);
});

test('Counting Rules: Referrals count ONLY when payment is confirmed and exclude refunds', async () => {
  const db = new DatabaseService(testEnv);

  const referrerSquad = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Parent Squad',
    problemStatement: 'Water monitoring system',
    solutionMedium: 'hardware',
    captainName: 'Priya Sen',
    captainEmail: 'priya@example.com',
    captainPhone: '9811111111',
    captainConsent: true,
    fee: 999,
    orderId: 'order_parent',
    provider: 'razorpay',
    participants: [{ name: 'Priya Sen', email: 'priya@example.com', phone: '9811111111', isCaptain: true }],
  });
  const code = mockStorage.teams.find((t) => t.id === referrerSquad.team_id).referral_code;

  // Referred Squad A: registered, payment pending
  const squadA = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Child Squad A',
    problemStatement: 'Clean energy tracker',
    solutionMedium: 'software',
    captainName: 'Ananya Roy',
    captainEmail: 'ananya@example.com',
    captainPhone: '9822222221',
    captainConsent: true,
    referralCode: code,
    fee: 999,
    orderId: 'order_child_a',
    provider: 'razorpay',
    participants: [{ name: 'Ananya Roy', email: 'ananya@example.com', phone: '9822222221', isCaptain: true }],
  });

  // Referred Squad B: registered, payment verified
  const squadB = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Child Squad B',
    problemStatement: 'Precision ag tech',
    solutionMedium: 'hardware',
    captainName: 'Vikram Joshi',
    captainEmail: 'vikram@example.com',
    captainPhone: '9822222222',
    captainConsent: true,
    referralCode: code,
    fee: 999,
    orderId: 'order_child_b',
    provider: 'cashfree',
    participants: [{ name: 'Vikram Joshi', email: 'vikram@example.com', phone: '9822222222', isCaptain: true }],
  });

  // Before any payments confirmed: count must be 0
  let stats = await db.getSquadReferralStats(referrerSquad.team_id, '2026');
  assert.equal(stats.paidReferralCount, 0, 'Pending squads must NOT count as referrals');

  // Confirm Squad B payment
  await db.markPaymentSuccess({
    orderId: 'order_child_b',
    capturedAmountSubunits: 99900,
    capturedCurrency: 'INR',
  });

  stats = await db.getSquadReferralStats(referrerSquad.team_id, '2026');
  assert.equal(stats.paidReferralCount, 1, 'Confirmed paid squad must count');

  // Confirm Squad A payment
  await db.markPaymentSuccess({
    orderId: 'order_child_a',
    capturedAmountSubunits: 99900,
    capturedCurrency: 'INR',
  });

  stats = await db.getSquadReferralStats(referrerSquad.team_id, '2026');
  assert.equal(stats.paidReferralCount, 2, 'Both confirmed paid squads must count');

  // Refund Squad B payment -> Count must immediately drop to 1 (no counter drift)
  await db.recordGatewayRefund({ provider: 'cashfree', orderId: 'order_child_b' });
  stats = await db.getSquadReferralStats(referrerSquad.team_id, '2026');
  assert.equal(stats.paidReferralCount, 1, 'Refunded payment must be excluded from referral count');
});

test('Part 2: Ambassador program application, approval, and rejection', async () => {
  const db = new DatabaseService(testEnv);

  // 1. Submit application via DatabaseService / Route
  const app = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Sameer Khan',
    email: 'sameer@chalapathi.ac.in',
    phone: '9876543210',
    college: 'Chalapathi University',
    year: '3rd Year',
    type: 'student_ambassador',
    socialHandles: { instagram: '@sameer_vayu', linkedin: 'linkedin.com/in/sameer' },
    audienceSize: '3,000+ peers',
  });

  assert.equal(app.name, 'Sameer Khan');
  assert.equal(app.status, 'pending');
  assert.equal(app.referral_code, null);

  // 2. Reject another application
  const appToReject = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Spam Applicant',
    email: 'spam@example.com',
    phone: '9000000000',
    type: 'influencer',
  });

  const rejected = await db.updateAmbassadorStatus(appToReject.id, 'rejected', {
    notes: 'Incomplete social profiles and unverifiable audience.',
  });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.notes, 'Incomplete social profiles and unverifiable audience.');
  assert.equal(rejected.referral_code, null);

  // 3. Approve Sameer
  const approved = await db.updateAmbassadorStatus(app.id, 'approved', {
    notes: 'Verified university leader.',
  });
  assert.equal(approved.status, 'approved');
  assert.ok(approved.referral_code);
  assert.ok(approved.referral_code.startsWith('AMB-'));

  // 4. Test Influencer custom code
  const infApp = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Tech Influencer Meera',
    email: 'meera@techchannel.tv',
    phone: '9988776655',
    type: 'influencer',
    audienceSize: '50K YouTube',
  });

  const approvedInf = await db.updateAmbassadorStatus(infApp.id, 'approved', {
    customCode: 'INF-MEERA26',
  });
  assert.equal(approvedInf.status, 'approved');
  assert.equal(approvedInf.referral_code, 'INF-MEERA26');
});

test('Part 2: Ambassador Leaderboard with Tie-Breaker and Contest End Cutoff', async () => {
  const db = new DatabaseService(testEnv);

  // Create two Student Ambassadors: Maya and Rahul
  const appMaya = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Maya Rao',
    email: 'maya@cu.edu',
    phone: '9811111110',
    college: 'Chalapathi University',
    type: 'student_ambassador',
  });
  const maya = await db.updateAmbassadorStatus(appMaya.id, 'approved', { customCode: 'AMB-MAYA' });

  const appRahul = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Rahul Varma',
    email: 'rahul@cu.edu',
    phone: '9811111120',
    college: 'Bapatla Engineering College',
    type: 'student_ambassador',
  });
  const rahul = await db.updateAmbassadorStatus(appRahul.id, 'approved', { customCode: 'AMB-RAHUL' });

  // Maya refers 2 squads, paid at 10:00 AM and 11:00 AM
  const maya1 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Maya Squad 1',
    problemStatement: 'Solar robotics',
    solutionMedium: 'hardware',
    captainName: 'Builder M1',
    captainEmail: 'm1@example.com',
    captainPhone: '9811000001',
    captainConsent: true,
    referralCode: maya.referral_code,
    fee: 999,
    orderId: 'order_maya_1',
    provider: 'razorpay',
    participants: [{ name: 'Builder M1', email: 'm1@example.com', phone: '9811000001', isCaptain: true }],
  });
  await db.markPaymentSuccess({ orderId: 'order_maya_1' });
  // Manually set verified_at to 10:00 AM
  mockStorage.payments.find((p) => p.order_id === 'order_maya_1').verified_at = '2026-11-10T10:00:00.000Z';

  const maya2 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Maya Squad 2',
    problemStatement: 'Health telemetry',
    solutionMedium: 'software',
    captainName: 'Builder M2',
    captainEmail: 'm2@example.com',
    captainPhone: '9811000002',
    captainConsent: true,
    referralCode: maya.referral_code,
    fee: 999,
    orderId: 'order_maya_2',
    provider: 'razorpay',
    participants: [{ name: 'Builder M2', email: 'm2@example.com', phone: '9811000002', isCaptain: true }],
  });
  await db.markPaymentSuccess({ orderId: 'order_maya_2' });
  // Set verified_at to 11:00 AM (Maya reached 2 referrals at 11:00 AM)
  mockStorage.payments.find((p) => p.order_id === 'order_maya_2').verified_at = '2026-11-10T11:00:00.000Z';

  // Rahul refers 2 squads, paid at 10:30 AM and 14:00 PM (Rahul reached 2 referrals at 14:00 PM)
  const rahul1 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Rahul Squad 1',
    problemStatement: 'AI Ag',
    solutionMedium: 'software',
    captainName: 'Builder R1',
    captainEmail: 'r1@example.com',
    captainPhone: '9811000003',
    captainConsent: true,
    referralCode: rahul.referral_code,
    fee: 999,
    orderId: 'order_rahul_1',
    provider: 'cashfree',
    participants: [{ name: 'Builder R1', email: 'r1@example.com', phone: '9811000003', isCaptain: true }],
  });
  await db.markPaymentSuccess({ orderId: 'order_rahul_1' });
  mockStorage.payments.find((p) => p.order_id === 'order_rahul_1').verified_at = '2026-11-10T10:30:00.000Z';

  const rahul2 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Rahul Squad 2',
    problemStatement: 'Wildfire sensor',
    solutionMedium: 'hybrid',
    captainName: 'Builder R2',
    captainEmail: 'r2@example.com',
    captainPhone: '9811000004',
    captainConsent: true,
    referralCode: rahul.referral_code,
    fee: 999,
    orderId: 'order_rahul_2',
    provider: 'cashfree',
    participants: [{ name: 'Builder R2', email: 'r2@example.com', phone: '9811000004', isCaptain: true }],
  });
  await db.markPaymentSuccess({ orderId: 'order_rahul_2' });
  mockStorage.payments.find((p) => p.order_id === 'order_rahul_2').verified_at = '2026-11-10T14:00:00.000Z';

  // Check Leaderboard: Both have 2 paid referrals, but Maya reached 2nd referral earlier (11:00 AM vs 14:00 PM)!
  let lb = await db.getAmbassadorLeaderboard('2026');
  assert.equal(lb.studentAmbassadors.length, 2);
  assert.equal(lb.studentAmbassadors[0].name, 'Maya Rao', 'Maya must rank #1 due to reaching count first');
  assert.equal(lb.studentAmbassadors[0].rank, 1);
  assert.equal(lb.studentAmbassadors[0].paidCount, 2);
  assert.equal(lb.studentAmbassadors[1].name, 'Rahul Varma', 'Rahul must rank #2');
  assert.equal(lb.studentAmbassadors[1].rank, 2);

  // Contest Cutoff Test: Set contest end time to 12:00 PM
  // Rahul's 2nd referral was at 14:00 PM, which is after the cutoff!
  await db.updateReferralConfig('2026', {
    referrals_contest_end_at: '2026-11-10T12:00:00.000Z',
  });

  lb = await db.getAmbassadorLeaderboard('2026');
  assert.equal(lb.studentAmbassadors[0].name, 'Maya Rao');
  assert.equal(lb.studentAmbassadors[0].paidCount, 2, 'Both of Mayas referrals occurred before cutoff');
  assert.equal(lb.studentAmbassadors[1].name, 'Rahul Varma');
  assert.equal(lb.studentAmbassadors[1].paidCount, 1, 'Rahuls 2nd referral occurred after cutoff so only 1 counts');
});

test('Counting Rules: Suspicious pattern detection for duplicate phone, payer, or private domain', () => {
  const normalSquads = [
    {
      id: '1',
      teamName: 'Squad 1',
      captainName: 'Alice',
      captainEmail: 'alice@gmail.com',
      captainPhone: '9876543210',
      status: 'confirmed',
    },
    {
      id: '2',
      teamName: 'Squad 2',
      captainName: 'Bob',
      captainEmail: 'bob@yahoo.com',
      captainPhone: '9876543211',
      status: 'confirmed',
    },
  ];

  const cleanFlags = detectSuspiciousPatterns(normalSquads);
  assert.equal(cleanFlags.length, 0, 'Normal registrations should have zero flags');

  const suspiciousSquads = [
    {
      id: '1',
      teamName: 'Suspicious 1',
      captainName: 'Same Captain',
      captainEmail: 'user1@customdomain.io',
      captainPhone: '9999988888',
      payerEmail: 'payer@company.com',
      status: 'confirmed',
    },
    {
      id: '2',
      teamName: 'Suspicious 2',
      captainName: 'Fake Name',
      captainEmail: 'user2@customdomain.io',
      captainPhone: '9999988888', // identical phone
      payerEmail: 'payer@company.com', // identical payer
      status: 'confirmed',
    },
    {
      id: '3',
      teamName: 'Suspicious 3',
      captainName: 'Third Guy',
      captainEmail: 'user3@customdomain.io', // 3 from private domain
      captainPhone: '9876500000',
      status: 'confirmed',
    },
  ];

  const flags = detectSuspiciousPatterns(suspiciousSquads);
  assert.ok(flags.length >= 2, 'Should detect suspicious phone and payer clustering');
  assert.ok(flags.some((f) => f.includes('identical phone number')));
  assert.ok(flags.some((f) => f.includes('funded by the same payer')));
  assert.ok(flags.some((f) => f.includes('private domain @customdomain.io')));
});

test('Milestone Calculation helper', () => {
  const milestones0 = calculateMilestones(0, [5, 10, 20]);
  assert.equal(milestones0[0].reached, false);
  assert.equal(milestones0[0].remaining, 5);

  const milestones7 = calculateMilestones(7, [5, 10, 20]);
  assert.equal(milestones7[0].reached, true);
  assert.equal(milestones7[0].remaining, 0);
  assert.equal(milestones7[1].reached, false);
  assert.equal(milestones7[1].remaining, 3);
});

test('HTTP Routes: /api/ambassadors/apply and /api/ambassadors/leaderboard', async () => {
  // 1. Submit application
  const applyRes = await ambassadorsRouter.fetch(
    new Request('http://localhost/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        name: 'Arjun Das',
        email: 'arjun@bec.ac.in',
        phone: '9848022338',
        college: 'Bapatla Engineering College',
        type: 'student_ambassador',
        termsAccepted: true,
        audienceSize: '1,500 students',
      }),
    }),
    testEnv
  );

  assert.equal(applyRes.status, 201);
  const applyJson = await applyRes.json();
  assert.equal(applyJson.success, true);
  assert.ok(applyJson.ambassadorId);

  // 2. Fetch public leaderboard
  const lbRes = await ambassadorsRouter.fetch(new Request('http://localhost/leaderboard'), testEnv);
  assert.equal(lbRes.status, 200);
  const lbJson = await lbRes.json();
  assert.equal(lbJson.success, true);
  assert.ok(Array.isArray(lbJson.studentAmbassadors));
  assert.ok(Array.isArray(lbJson.influencers));
});

test('HTTP Routes: /api/referrals/validate/:code and /api/referrals/squad/:teamId', async () => {
  const db = new DatabaseService(testEnv);

  const team = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Validator Squad',
    problemStatement: 'Secure router',
    solutionMedium: 'hardware',
    captainName: 'Deepak',
    captainEmail: 'deepak@example.com',
    captainPhone: '9876543219',
    captainConsent: true,
    fee: 999,
    orderId: 'order_val_1',
    provider: 'razorpay',
    participants: [{ name: 'Deepak', email: 'deepak@example.com', phone: '9876543219', isCaptain: true }],
  });

  const teamCode = mockStorage.teams.find((t) => t.id === team.team_id).referral_code;

  // Validate real code
  const valRes = await referralsRouter.fetch(
    new Request(`http://localhost/validate/${teamCode}`),
    testEnv
  );
  assert.equal(valRes.status, 200);
  const valJson = await valRes.json();
  assert.equal(valJson.valid, true);
  assert.equal(valJson.type, 'squad');

  // Validate fake code
  const fakeRes = await referralsRouter.fetch(
    new Request('http://localhost/validate/FAKE-CODE-123'),
    testEnv
  );
  const fakeJson = await fakeRes.json();
  assert.equal(fakeJson.valid, false);

  // Get squad stats
  const squadRes = await referralsRouter.fetch(
    new Request(`http://localhost/squad/${team.team_id}`),
    testEnv
  );
  assert.equal(squadRes.status, 200);
  const squadJson = await squadRes.json();
  assert.equal(squadJson.referralCode, teamCode);
  assert.equal(squadJson.paidReferralCount, 0);
});

test('Admin Routes: /api/admin/referrals/overview, ambassadors, config patch, and export', async () => {
  const db = new DatabaseService(testEnv);

  // Create an approved ambassador
  const app = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Admin Test Ambassador',
    email: 'admin.amb@example.com',
    phone: '9812345678',
    type: 'student_ambassador',
  });
  await db.updateAmbassadorStatus(app.id, 'approved');

  const adminHeaders = {
    Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  // Overview
  const overRes = await adminRouter.fetch(new Request('http://localhost/referrals/overview', { headers: adminHeaders }), testEnv);
  assert.equal(overRes.status, 200);
  const overJson = await overRes.json();
  assert.equal(overJson.success, true);
  assert.equal(overJson.stats.ambassadorsTotal, 1);
  assert.equal(overJson.stats.ambassadorsApproved, 1);

  // List ambassadors
  const listRes = await adminRouter.fetch(new Request('http://localhost/referrals/ambassadors', { headers: adminHeaders }), testEnv);
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.success, true);
  assert.equal(listJson.ambassadors.length, 1);

  // Update config
  const patchRes = await adminRouter.fetch(
    new Request('http://localhost/referrals/config', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        referrals_enabled: false,
        referrals_milestone_thresholds: [{ threshold: 10, reward_label: '' }, { threshold: 25, reward_label: 'Creator kit' }, { threshold: 50, reward_label: '' }],
      }),
    }),
    testEnv
  );
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  assert.equal(patchJson.config.referrals_enabled, false);
  assert.deepEqual(patchJson.config.referrals_milestone_thresholds, [{ threshold: 10, reward_label: '' }, { threshold: 25, reward_label: 'Creator kit' }, { threshold: 50, reward_label: '' }]);

  // CSV Export
  const exportRes = await adminRouter.fetch(new Request('http://localhost/referrals/export', { headers: adminHeaders }), testEnv);
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.headers.get('Content-Type')?.includes('text/csv'));
  const csv = await exportRes.text();
  assert.ok(csv.includes('Ambassador ID,Name,Email'));
  assert.ok(csv.includes('Admin Test Ambassador'));
});

test('Item 1: Base URL configuration, default https://vayuthon.genmitra.com, and no vayuthon.com in referral paths', async () => {
  const { DEFAULT_SITE_URL, resolveSiteUrl } = await import('../../shared/referrals.ts');
  assert.equal(DEFAULT_SITE_URL, 'https://vayuthon.genmitra.com');

  // Default URL
  const defaultLink = buildReferralLink('AMB-TEST1');
  assert.equal(defaultLink, 'https://vayuthon.genmitra.com/?ref=AMB-TEST1');
  assert.ok(!defaultLink.includes('vayuthon.com/?'), 'Must not contain old vayuthon.com link');

  // Custom configured URL
  const customLink = buildReferralLink('AMB-TEST2', 'https://custom-portal.org');
  assert.equal(customLink, 'https://custom-portal.org/?ref=AMB-TEST2');

  // DatabaseService & ReminderService respect configured and default site URL
  const db = new DatabaseService({ ...testEnv, PUBLIC_SITE_URL: undefined });
  const stats = await db.getSquadReferralStats('fake-id');
  assert.ok(!stats.referralLink.includes('vayuthon.com'));
});

test('Item 2: Refunds and cancellations must not count toward leaderboard, squad stats or CSV export', async () => {
  const db = new DatabaseService(testEnv);

  // Create ambassador
  const amb = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Refund Test Amb',
    email: 'refund.amb@example.com',
    phone: '9888877771',
    type: 'student_ambassador',
  });
  const approved = await db.updateAmbassadorStatus(amb.id, 'approved', { customCode: 'AMB-REFUND' });
  const ambCode = approved.referral_code;

  // Register referred squad
  const squad = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Squad To Refund',
    problemStatement: 'Green Energy',
    solutionMedium: 'hardware',
    captainName: 'Chetan',
    captainEmail: 'chetan@example.com',
    captainPhone: '9811122233',
    captainConsent: true,
    fee: 999,
    referralCode: ambCode,
    orderId: 'order_refund_test',
    provider: 'razorpay',
    participants: [{ name: 'Chetan', email: 'chetan@example.com', phone: '9811122233', isCaptain: true }],
  });

  // 1. Unpaid: count is 0
  let qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 0);

  // 2. Paid: mark payment success
  await db.markPaymentSuccess({ orderId: 'order_refund_test', paymentId: 'pay_refund_test' });
  const team = mockStorage.teams.find((t) => t.id === squad.team_id);
  team.status = 'confirmed';

  qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 1);

  let leaderboard = await db.getAmbassadorLeaderboard('2026');
  let entry = leaderboard.studentAmbassadors.find((a) => a.id === amb.id);
  assert.equal(entry.paidCount, 1);

  // 3. Record the gateway refund
  await db.recordGatewayRefund({ provider: 'razorpay', orderId: 'order_refund_test' });

  // Verify count is immediately 0 everywhere
  qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 0);

  leaderboard = await db.getAmbassadorLeaderboard('2026');
  entry = leaderboard.studentAmbassadors.find((a) => a.id === amb.id);
  assert.equal(entry.paidCount, 0);

  // Check CSV export reflects 0
  const adminHeaders = { Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}` };
  const exportRes = await adminRouter.fetch(new Request('http://localhost/referrals/export', { headers: adminHeaders }), testEnv);
  const csv = await exportRes.text();
  assert.ok(csv.includes('"Refund Test Amb"'));
  assert.ok(csv.includes('"0"')); // 0 paid referrals
});

test('Item 3: Contest cutoff: empty cutoff allows all, active cutoff excludes later payments across leaderboard, CSV, and tie-breaker', async () => {
  const db = new DatabaseService(testEnv);

  const ambA = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Ambassador Alpha',
    email: 'alpha@example.com',
    phone: '9900011111',
    type: 'student_ambassador',
  });
  await db.updateAmbassadorStatus(ambA.id, 'approved', { customCode: 'AMB-ALPHA' });

  const ambB = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Ambassador Beta',
    email: 'beta@example.com',
    phone: '9900022222',
    type: 'student_ambassador',
  });
  await db.updateAmbassadorStatus(ambB.id, 'approved', { customCode: 'AMB-BETA' });

  // Squad 1 for Alpha paid before cutoff (2026-12-01)
  const squad1 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Alpha Squad 1',
    problemStatement: 'Problem 1',
    solutionMedium: 'software',
    captainName: 'A1',
    captainEmail: 'a1@example.com',
    captainPhone: '9900011101',
    captainConsent: true,
    fee: 999,
    referralCode: 'AMB-ALPHA',
    orderId: 'order_a1',
    provider: 'razorpay',
    participants: [{ name: 'A1', email: 'a1@example.com', phone: '9900011101', isCaptain: true }],
  });
  mockStorage.payments.push({
    id: 'pay_a1',
    team_id: squad1.team_id,
    order_id: 'order_a1',
    amount: 999,
    status: 'success',
    verified_at: '2026-12-01T10:00:00Z',
    created_at: '2026-12-01T10:00:00Z',
  });
  mockStorage.teams.find((t) => t.id === squad1.team_id).status = 'confirmed';

  // Squad 2 for Alpha paid AFTER cutoff (2026-12-15)
  const squad2 = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Alpha Squad 2',
    problemStatement: 'Problem 2',
    solutionMedium: 'software',
    captainName: 'A2',
    captainEmail: 'a2@example.com',
    captainPhone: '9900011102',
    captainConsent: true,
    fee: 999,
    referralCode: 'AMB-ALPHA',
    orderId: 'order_a2',
    provider: 'razorpay',
    participants: [{ name: 'A2', email: 'a2@example.com', phone: '9900011102', isCaptain: true }],
  });
  mockStorage.payments.push({
    id: 'pay_a2',
    team_id: squad2.team_id,
    order_id: 'order_a2',
    amount: 999,
    status: 'success',
    verified_at: '2026-12-15T10:00:00Z',
    created_at: '2026-12-15T10:00:00Z',
  });
  mockStorage.teams.find((t) => t.id === squad2.team_id).status = 'confirmed';

  // Case A: referrals_contest_end_at is null (no cutoff)
  mockStorage.config.referrals_contest_end_at = null;
  let qualifiedNoCutoff = await db.getQualifiedReferrals('AMB-ALPHA', null);
  assert.equal(qualifiedNoCutoff.length, 2, 'Without cutoff, both referrals count');

  let leaderboardNoCutoff = await db.getAmbassadorLeaderboard('2026');
  let alphaEntry = leaderboardNoCutoff.studentAmbassadors.find((a) => a.id === ambA.id);
  assert.equal(alphaEntry.paidCount, 2);

  // Case B: Set cutoff to 2026-12-10T00:00:00Z
  mockStorage.config.referrals_contest_end_at = '2026-12-10T00:00:00Z';

  // With cutoff: Alpha should have only 1 referral count
  let qualifiedWithCutoff = await db.getQualifiedReferrals('AMB-ALPHA', '2026-12-10T00:00:00Z');
  assert.equal(qualifiedWithCutoff.length, 1, 'Payments after cutoff must be excluded');

  let leaderboardWithCutoff = await db.getAmbassadorLeaderboard('2026');
  alphaEntry = leaderboardWithCutoff.studentAmbassadors.find((a) => a.id === ambA.id);
  assert.equal(alphaEntry.paidCount, 1);

  // All ambassadors and CSV export must match the cutoff
  const allAmb = await db.getAllAmbassadors('2026');
  const ambRecord = allAmb.find((a) => a.id === ambA.id);
  assert.equal(ambRecord.paidCount, 1, 'Admin view and CSV data must respect cutoff');
});

test('Item 4: Ambassador emails: ack on apply, approval with milestone & link, polite rejection with notes, failure resilience, and resend', async () => {
  const envWithSimulated = {
    ...testEnv,
    ALLOW_SIMULATED_EMAILS: 'true',
  };
  const reminder = new ReminderService(envWithSimulated);
  const db = new DatabaseService(envWithSimulated);

  // 1. Application submission sends ack
  const appRes = await ambassadorsRouter.fetch(
    new Request('http://localhost/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionSlug: '2026',
        name: 'Email Tester',
        email: 'email.tester@example.com',
        phone: '9876500001',
        type: 'student_ambassador',
        termsAccepted: true,
      }),
    }),
    envWithSimulated
  );
  assert.equal(appRes.status, 201);
  const appData = await appRes.json();
  assert.equal(appData.success, true);

  // Verify ack email logged
  const ackLog = mockStorage.sentEmails.find((e) => e.recipient_email === 'email.tester@example.com');
  assert.ok(ackLog, 'Ack email must be dispatched and logged');
  assert.equal(ackLog.template_type, 'ambassador_application_ack');

  // 2. Approval email
  const adminHeaders = {
    Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}`,
    'Content-Type': 'application/json',
  };

  const approveRes = await adminRouter.fetch(
    new Request(`http://localhost/referrals/ambassadors/${appData.ambassadorId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'approved',
        customCode: 'AMB-EMAILTEST',
      }),
    }),
    envWithSimulated
  );
  assert.equal(approveRes.status, 200);
  const approveData = await approveRes.json();
  assert.equal(approveData.success, true);
  assert.equal(approveData.emailSent, true);

  const approvalLog = mockStorage.sentEmails.find(
    (e) => e.recipient_email === 'email.tester@example.com' && e.template_type === 'ambassador_approval'
  );
  assert.ok(approvalLog, 'Approval email must be dispatched and logged');

  // 3. Rejection email with shareable note
  const rejectApp = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Reject Candidate',
    email: 'reject.tester@example.com',
    phone: '9876500002',
    type: 'influencer',
  });

  const rejectRes = await adminRouter.fetch(
    new Request(`http://localhost/referrals/ambassadors/${rejectApp.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'rejected',
        notes: 'Followers count below minimum requirement',
        shareNotesWithApplicant: true,
      }),
    }),
    envWithSimulated
  );
  assert.equal(rejectRes.status, 200);
  const rejectLog = mockStorage.sentEmails.find(
    (e) => e.recipient_email === 'reject.tester@example.com' && e.template_type === 'ambassador_rejection'
  );
  assert.ok(rejectLog, 'Rejection email must be logged');

  // 4. Email failure resilience (without ALLOW_SIMULATED_EMAILS, delivery fails gracefully)
  const envNoEmail = {
    ...testEnv,
    ALLOW_SIMULATED_EMAILS: 'false',
    SENDGRID_API_KEY: undefined,
    RESEND_API_KEY: undefined,
    BREVO_API_KEY: undefined,
  };
  const failApp = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Failure Candidate',
    email: 'failure.tester@example.com',
    phone: '9876500003',
    type: 'student_ambassador',
  });

  const failApproveRes = await adminRouter.fetch(
    new Request(`http://localhost/referrals/ambassadors/${failApp.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ action: 'approved' }),
    }),
    envNoEmail
  );
  assert.equal(failApproveRes.status, 200, 'Approval must succeed even if email delivery fails');
  const failApproveJson = await failApproveRes.json();
  assert.equal(failApproveJson.success, true);
  assert.equal(failApproveJson.emailSent, false);
  assert.equal(failApproveJson.ambassador.email_status, 'failed');

  // 5. Resend email endpoint
  const resendRes = await adminRouter.fetch(
    new Request(`http://localhost/referrals/ambassadors/${failApp.id}/resend-email`, {
      method: 'POST',
      headers: adminHeaders,
    }),
    envWithSimulated
  );
  assert.equal(resendRes.status, 200);
  const resendJson = await resendRes.json();
  assert.equal(resendJson.success, true);
  assert.equal(resendJson.emailStatus, 'sent');

  const pending = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'Pending Retry Candidate',
    email: 'pending.retry@example.com',
    phone: '9876500004',
    type: 'student_ambassador',
  });
  await db.updateAmbassadorEmailStatus(pending.id, 'failed', 'No email API key configured.');
  const retryPending = (env) => adminRouter.fetch(
    new Request(`http://localhost/referrals/ambassadors/${pending.id}/resend-email`, {
      method: 'POST',
      headers: adminHeaders,
    }),
    env,
  );
  const failedRetry = await retryPending(envNoEmail);
  assert.equal(failedRetry.status, 502);
  assert.equal((await failedRetry.json()).emailError, 'No email API key configured.');
  const successfulRetry = await retryPending(envWithSimulated);
  assert.equal(successfulRetry.status, 200);
  assert.equal((await successfulRetry.json()).emailStatus, 'sent');
  assert.equal((await db.getAmbassadorById(pending.id)).status, 'pending');
  assert.ok(mockStorage.sentEmails.some((email) =>
    email.recipient_email === pending.email && email.template_type === 'ambassador_application_ack'
  ));
});

test('Item 5: End-to-end full flow: approve ambassador -> squad register with ref -> pay -> refund -> self-referral check', async () => {
  const db = new DatabaseService(testEnv);

  // Step 1: Create and approve ambassador
  const amb = await db.createAmbassadorApplication({
    editionSlug: '2026',
    name: 'E2E Ambassador',
    email: 'e2e.amb@example.com',
    phone: '9876543210',
    college: 'Chalapathi University',
    type: 'student_ambassador',
  });
  const approvedAmb = await db.updateAmbassadorStatus(amb.id, 'approved', { customCode: 'AMB-E2E-100' });
  const ambCode = approvedAmb.referral_code;
  assert.equal(ambCode, 'AMB-E2E-100');

  // Step 2: Register a squad using ?ref=AMB-E2E-100
  const referredSquad = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'E2E Referred Squad',
    problemStatement: 'Solar Microgrids',
    solutionMedium: 'hardware',
    captainName: 'Rohit Verma',
    captainEmail: 'rohit@external.org',
    captainPhone: '9123456789',
    captainConsent: true,
    fee: 999,
    referralCode: ambCode,
    orderId: 'order_e2e_1',
    provider: 'razorpay',
    participants: [{ name: 'Rohit Verma', email: 'rohit@external.org', phone: '9123456789', isCaptain: true }],
  });
  assert.ok(referredSquad.team_id);
  const registeredTeam = mockStorage.teams.find((t) => t.id === referredSquad.team_id);
  assert.equal(registeredTeam.referred_by_code, 'AMB-E2E-100');
  assert.equal(registeredTeam.referrer_type, 'student_ambassador');

  // Ambassador paid count before payment is 0
  let qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 0);

  // Step 3: Complete payment
  await db.markPaymentSuccess({ orderId: 'order_e2e_1', paymentId: 'pay_e2e_1' });
  registeredTeam.status = 'confirmed';

  // Count goes to 1!
  qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 1);
  let leaderboard = await db.getAmbassadorLeaderboard('2026');
  let ambEntry = leaderboard.studentAmbassadors.find((a) => a.id === amb.id);
  assert.equal(ambEntry.paidCount, 1);

  // Step 4: Refund payment
  await db.recordGatewayRefund({ provider: 'razorpay', orderId: 'order_e2e_1' });

  // Count goes back to 0!
  qualified = await db.getQualifiedReferrals(ambCode);
  assert.equal(qualified.length, 0);
  leaderboard = await db.getAmbassadorLeaderboard('2026');
  ambEntry = leaderboard.studentAmbassadors.find((a) => a.id === amb.id);
  assert.equal(ambEntry.paidCount, 0);

  // Step 5: Self-referral attempt (same captain email as ambassador)
  const selfRefSquad = await db.createTeamAtomic({
    editionSlug: '2026',
    teamName: 'Self Refer Squad',
    problemStatement: 'AI Assist',
    solutionMedium: 'software',
    captainName: 'E2E Ambassador',
    captainEmail: 'e2e.amb@example.com', // Matching ambassador email
    captainPhone: '9999988888',
    captainConsent: true,
    fee: 999,
    referralCode: ambCode,
    orderId: 'order_self_ref',
    provider: 'razorpay',
    participants: [{ name: 'E2E Ambassador', email: 'e2e.amb@example.com', phone: '9999988888', isCaptain: true }],
  });
  assert.ok(selfRefSquad.team_id, 'Registration must still succeed cleanly');
  const selfTeam = mockStorage.teams.find((t) => t.id === selfRefSquad.team_id);
  assert.equal(selfTeam.referred_by_code, null, 'Attribution must be null on self-referral');
  assert.equal(selfTeam.referrer_type, null, 'Referrer type must be null on self-referral');
});

test('Milestone crossing records once, emails once, and remains in admin history after a refund', async () => {
  const env = { ...testEnv, ALLOW_SIMULATED_EMAILS: 'true' };
  const db = new DatabaseService(env);
  const reminder = new ReminderService(env);
  mockStorage.config.referrals_milestone_thresholds = [{ threshold: 1, reward_label: 'Creator kit' }];
  const ambassador = await db.createAmbassadorApplication({ name: 'Mira Milestone', email: 'mira.milestone@example.com', phone: '9876500011', type: 'student_ambassador' });
  const approved = await db.updateAmbassadorStatus(ambassador.id, 'approved', { customCode: 'AMB-MIRA' });
  const referred = await db.createTeamAtomic({ editionSlug: '2026', teamName: 'Milestone Squad', problemStatement: 'Wind grid', solutionMedium: 'software', captainName: 'Referred Captain', captainEmail: 'referred.milestone@example.com', captainPhone: '9876500012', captainConsent: true, referralCode: approved.referral_code, fee: 999, orderId: 'order_milestone_1', provider: 'razorpay', participants: [{ name: 'Referred Captain', email: 'referred.milestone@example.com', phone: '9876500012', isCaptain: true }] });
  await db.markPaymentSuccess({ orderId: 'order_milestone_1' });
  await reminder.dispatchAmbassadorMilestones(referred.team_id);
  await reminder.dispatchAmbassadorMilestones(referred.team_id);
  const emails = mockStorage.sentEmails.filter((email) => email.template_type === 'ambassador_milestone');
  assert.equal(emails.length, 1);
  assert.equal(mockStorage.ambassadorMilestoneEvents.length, 1);
  await db.recordGatewayRefund({ provider: 'razorpay', orderId: 'order_milestone_1' });
  const [event] = await db.getAmbassadorMilestoneEvents('2026');
  assert.equal(event.noLongerQualifies, true);
  assert.equal(mockStorage.ambassadorMilestoneEvents.length, 1);
});

test('Approval provisions one Auth user, links it, and sends our approval email with a password setup link', async () => {
  const env = { ...testEnv, EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'brevo_test_key', RESEND_API_KEY: 'unused_test_key' };
  const db = new DatabaseService(env);
  const ambassador = await db.createAmbassadorApplication({ name: 'New Auth Ambassador', email: 'new.auth.amb@example.com', phone: '9876500021', type: 'influencer' });
  const originalFetch = globalThis.fetch;
  let sentPayload;
  let sentRequest;
  globalThis.fetch = async (url, options) => {
    sentRequest = { url, headers: options.headers };
    sentPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ messageId: 'brevo-test-id' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  let response;
  try {
    response = await adminRouter.fetch(new Request(`http://localhost/referrals/ambassadors/${ambassador.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approved' }) }), env);
  } finally { globalThis.fetch = originalFetch; }
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.existingAuthUserLinked, false);
  const linked = mockStorage.ambassadors[0];
  assert.ok(linked.auth_user_id);
  assert.equal(mockStorage.users.length, 1);
  const approvalEmails = mockStorage.sentEmails.filter((email) => email.template_type === 'ambassador_approval');
  assert.equal(approvalEmails.length, 1);
  assert.equal(sentRequest.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(sentRequest.headers['api-key'], 'brevo_test_key');
  assert.deepEqual(sentPayload.to, [{ email: ambassador.email }]);
  assert.match(sentPayload.htmlContent, /\/ambassadors\/set-password#token_hash=/);
  assert.match(sentPayload.htmlContent, /24H OPEN INNOVATION SPRINT/);
  assert.match(sentPayload.htmlContent, /vayuthon-logo\.png/);
  assert.match(sentPayload.htmlContent, /Organized by GenMitra Innovations LLP/);
  assert.match(sentPayload.htmlContent, /Set your ambassador account password/);
  assert.doesNotMatch(JSON.stringify(payload), /access_token|password|setupLink/i);
  assert.equal(mockStorage.sentEmails.some((email) => email.template_type.startsWith('supabase_')), false);
});

test('Approval links an existing account without changing its password or sending a recovery link', async () => {
  const env = { ...testEnv, RESEND_API_KEY: 'resend_test_key' };
  const db = new DatabaseService(env);
  await db.signUpUser({ email: 'existing.amb@example.com', password: 'original-password-123', fullName: 'Existing Account', role: 'captain', autoConfirm: true });
  const user = mockStorage.users[0];
  const ambassador = await db.createAmbassadorApplication({ name: 'Existing Captain', email: user.email, phone: '9876500022', type: 'student_ambassador' });
  const originalFetch = globalThis.fetch;
  let sentPayload;
  globalThis.fetch = async (_url, options) => {
    sentPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: 'resend-existing-test-id' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  let response;
  try {
    response = await adminRouter.fetch(new Request(`http://localhost/referrals/ambassadors/${ambassador.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approved' }) }), env);
  } finally { globalThis.fetch = originalFetch; }
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.existingAuthUserLinked, true);
  assert.equal(mockStorage.ambassadors[0].auth_user_id, user.id);
  assert.equal(user.password, 'original-password-123');
  assert.equal(mockStorage.users.length, 1);
  assert.equal(mockStorage.sentEmails.filter((email) => email.template_type === 'ambassador_approval').length, 1);
  assert.match(sentPayload.text, /\/ambassadors\/login/);
  assert.match(sentPayload.text, /existing Vayuthon password/);
  assert.doesNotMatch(sentPayload.text + sentPayload.html, /\/ambassadors\/set-password|access_token|recovery link/i);
});

test('A squad captain retains squad access and gains only approved ambassador access', async () => {
  const db = new DatabaseService(testEnv);
  await db.signUpUser({ email: 'portal.owner@example.com', password: 'portal-password-123', fullName: 'Portal Owner', role: 'captain', autoConfirm: true });
  const user = mockStorage.users[0];
  mockStorage.teams.push({ id: 'shared-captain-team', edition_slug: '2026', captain_user_id: user.id, captain_email: user.email, captain_name: 'Portal Owner', captain_phone: '9876500023', team_name: 'Portal Squad', problem_statement_title: 'Wind safety', solution_medium: 'software', status: 'confirmed', payments: [], submissions: [] });
  const ambassador = await db.createAmbassadorApplication({ name: 'Portal Owner', email: user.email, phone: '9876500023', type: 'influencer' });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(ambassador.id, 'https://vayuthon.genmitra.com/ambassadors/set-password');
  await db.updateAmbassadorStatus(ambassador.id, 'approved');

  const success = await ambassadorsRouter.fetch(new Request('http://localhost/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'portal-password-123' }) }), testEnv);
  assert.equal(success.status, 200);
  const session = await success.json();
  const token = session.session.access_token;
  assert.equal(session.user.role, 'captain');
  assert.equal((await db.getUserByToken(token)).role, 'captain');

  const wrongPassword = await ambassadorsRouter.fetch(new Request('http://localhost/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'wrong-password' }) }), testEnv);
  const wrongEmail = await ambassadorsRouter.fetch(new Request('http://localhost/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'absent@example.com', password: 'wrong-password' }) }), testEnv);
  assert.equal((await wrongPassword.json()).error, (await wrongEmail.json()).error);

  const dashboardResponse = await ambassadorsRouter.fetch(new Request('http://localhost/me', { headers: { Authorization: `Bearer ${token}` } }), testEnv);
  assert.equal(dashboardResponse.status, 200);
  const dashboardJson = await dashboardResponse.text();
  assert.doesNotMatch(dashboardJson, /portal-password-123|access_token|refresh_token|dashboard_token_hash|auth_user_id|email|phone/i);
  const squadResponse = await squadRouter.fetch(new Request('http://localhost/overview', { headers: { Authorization: `Bearer ${token}` } }), testEnv);
  const adminResponse = await adminRouter.fetch(new Request('http://localhost/referrals/overview', { headers: { Authorization: `Bearer ${token}` } }), testEnv);
  assert.equal(squadResponse.status, 200);
  assert.equal((await squadResponse.json()).team.teamName, 'Portal Squad');
  assert.equal(adminResponse.status, 403);

  await db.updateAmbassadorStatus(ambassador.id, 'suspended', { notes: 'Test suspension' });
  assert.equal(user.banned, false);
  assert.equal(mockStorage.ambassadors[0].auth_access_banned_by_ambassador, false);
  const suspendedAmbassador = await ambassadorsRouter.fetch(new Request('http://localhost/me', { headers: { Authorization: `Bearer ${token}` } }), testEnv);
  const retainedSquad = await squadRouter.fetch(new Request('http://localhost/overview', { headers: { Authorization: `Bearer ${token}` } }), testEnv);
  assert.equal(suspendedAmbassador.status, 403);
  assert.equal(retainedSquad.status, 200);
});

test('An ambassador-only account cannot read squad or admin data', async () => {
  const db = new DatabaseService(testEnv);
  const ambassador = await db.createAmbassadorApplication({ name: 'Ambassador Only', email: 'ambassador.only@example.com', phone: '9876500027', type: 'student_ambassador' });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(ambassador.id, 'https://vayuthon.genmitra.com/ambassadors/set-password');
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  const owner = mockStorage.users[0];
  owner.password = 'ambassador-only-password';
  const login = await ambassadorsRouter.fetch(new Request('http://localhost/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: owner.email, password: owner.password }) }), testEnv);
  assert.equal(login.status, 200);
  const loginJson = await login.json();
  const token = loginJson.session.access_token;
  assert.equal(loginJson.user.role, 'ambassador');
  assert.equal((await ambassadorsRouter.fetch(new Request('http://localhost/me', { headers: { Authorization: `Bearer ${token}` } }), testEnv)).status, 200);
  assert.ok([403, 404].includes((await squadRouter.fetch(new Request('http://localhost/overview', { headers: { Authorization: `Bearer ${token}` } }), testEnv)).status));
  assert.equal((await adminRouter.fetch(new Request('http://localhost/referrals/overview', { headers: { Authorization: `Bearer ${token}` } }), testEnv)).status, 403);
});

test('Squad and admin sessions cannot access ambassador data; standalone suspension bans and restoration unbans', async () => {
  const db = new DatabaseService(testEnv);
  await db.signUpUser({ email: 'ordinary.captain@example.com', password: 'captain-password', fullName: 'Captain User', role: 'captain', autoConfirm: true });
  await db.signUpUser({ email: 'organizer@example.com', password: 'organizer-password', fullName: 'Admin User', role: 'admin', autoConfirm: true });
  const ambassador = await db.createAmbassadorApplication({ name: 'Status Test', email: 'status.test@example.com', phone: '9876500024', type: 'student_ambassador' });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(ambassador.id, 'https://vayuthon.genmitra.com/ambassadors/set-password');
  await db.updateAmbassadorStatus(ambassador.id, 'approved');

  const standaloneOwner = mockStorage.users.find((user) => user.email === 'status.test@example.com');
  standaloneOwner.password = 'status-test-password';
  for (const user of mockStorage.users.slice(0, 2)) {
    const response = await ambassadorsRouter.fetch(new Request('http://localhost/me', { headers: { Authorization: `Bearer mock-jwt-${user.id}` } }), testEnv);
    assert.equal(response.status, 403);
  }

  const owner = standaloneOwner;
  await db.updateAmbassadorStatus(ambassador.id, 'suspended', { notes: 'Reviewing suspicious registrations' });
  assert.equal(owner.banned, true);
  assert.equal(mockStorage.ambassadors[0].auth_access_banned_by_ambassador, true);
  assert.equal(await db.getAmbassadorDashboardForAuthUser(owner.id), null);
  const blocked = await ambassadorsRouter.fetch(new Request('http://localhost/me', { headers: { Authorization: `Bearer mock-jwt-${owner.id}` } }), testEnv);
  assert.equal(blocked.status, 401);
  await assert.rejects(() => db.signInUser({ email: owner.email, password: owner.password }), /Invalid email or password/);
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  assert.equal(owner.banned, false);
  assert.equal(mockStorage.ambassadors[0].auth_access_banned_by_ambassador, false);
  const restoredLogin = await ambassadorsRouter.fetch(new Request('http://localhost/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: owner.email, password: owner.password }) }), testEnv);
  assert.equal(restoredLogin.status, 200);
});

test('Admin Auth users cannot be linked to ambassador applications', async () => {
  const db = new DatabaseService(testEnv);
  await db.signUpUser({ email: 'separate.admin@example.com', password: 'admin-password', fullName: 'Separate Admin', role: 'admin', autoConfirm: true });
  const ambassador = await db.createAmbassadorApplication({ name: 'Admin Applicant', email: 'separate.admin@example.com', phone: '9876500026', type: 'influencer' });
  const response = await adminRouter.fetch(new Request(`http://localhost/referrals/ambassadors/${ambassador.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approved' }) }), testEnv);
  const payload = await response.json();
  assert.equal(response.status, 400);
  assert.match(payload.error, /admin account.*different email/i);
  assert.equal(mockStorage.ambassadors[0].auth_user_id, undefined);
  assert.equal(mockStorage.ambassadors[0].status, 'pending');
});

test('Admin password reset creates an audited link and sends no email', async () => {
  const db = new DatabaseService(testEnv);
  const ambassador = await db.createAmbassadorApplication({ name: 'Reset Owner', email: 'reset.owner@example.com', phone: '9876500025', type: 'influencer' });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(ambassador.id, 'https://vayuthon.genmitra.com/ambassadors/set-password');
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  mockStorage.sentEmails = [];
  const response = await adminRouter.fetch(new Request(`http://localhost/referrals/ambassadors/${ambassador.id}/reset-password`, { method: 'POST', headers: { Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}` } }), testEnv);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.match(result.resetLink, /\/ambassadors\/set-password#token_hash=/);
  assert.equal(result.generatedBy, 'system_admin');
  assert.equal(mockStorage.ambassadorAuthAudit.length, 1);
  assert.equal(mockStorage.sentEmails.length, 0);
});

test('Ambassador acknowledgement and milestone email controls default on; self-service password reset defaults off and limits each email to one request per hour', async () => {
  const db = new DatabaseService(testEnv);
  const overview = await db.getReferralsOverview();
  assert.equal(overview.config.ambassador_application_ack_enabled, true);
  assert.equal(overview.config.ambassador_milestone_emails_enabled, true);
  assert.equal(overview.config.ambassador_self_service_password_reset_enabled, false);
  assert.equal(await db.claimAmbassadorPasswordResetRequest('hourly@example.com'), true);
  assert.equal(await db.claimAmbassadorPasswordResetRequest('HOURLY@example.com'), false);
});

test('Ambassador application API rejects missing contest rules acceptance and persists accepted terms', async () => {
  const rejected = await ambassadorsRouter.fetch(new Request('http://localhost/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'No Terms', email: 'no.terms@example.com', phone: '9876500031', type: 'influencer' }) }), testEnv);
  assert.equal(rejected.status, 400);
  assert.equal(mockStorage.ambassadors.length, 0);
  const accepted = await ambassadorsRouter.fetch(new Request('http://localhost/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Accepted Terms', email: 'accepted.terms@example.com', phone: '9876500032', type: 'influencer', termsAccepted: true, termsVersion: 'v1' }) }), testEnv);
  assert.equal(accepted.status, 201);
  const ambassador = mockStorage.ambassadors[0];
  assert.ok(ambassador.terms_accepted_at);
  assert.equal(ambassador.terms_version, 'v1');
});

test('Disqualified ambassadors disappear from public standings and require a reason', async () => {
  const db = new DatabaseService(testEnv);
  const ambassador = await db.createAmbassadorApplication({ name: 'Standing Candidate', email: 'standing.candidate@example.com', phone: '9876500041', type: 'student_ambassador' });
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  assert.equal((await db.getAmbassadorLeaderboard()).studentAmbassadors.length, 1);
  await assert.rejects(() => db.updateAmbassadorStatus(ambassador.id, 'disqualified'), /reason is required/i);
  await db.updateAmbassadorStatus(ambassador.id, 'disqualified', { notes: 'Verified duplicate referral activity' });
  assert.equal((await db.getAmbassadorLeaderboard()).studentAmbassadors.length, 0);
});

test('Excluded referrals stop counting and can be restored with an audit trail', async () => {
  const db = new DatabaseService(testEnv);
  const ambassador = await db.createAmbassadorApplication({ name: 'Exclusion Referrer', email: 'exclusion.referrer@example.com', phone: '9876500051', type: 'influencer' });
  const approved = await db.updateAmbassadorStatus(ambassador.id, 'approved');
  const team = await db.createTeamAtomic({ editionSlug: '2026', teamName: 'Excluded Squad', problemStatement: 'Wind grid', solutionMedium: 'hardware', captainName: 'Excluded Captain', captainEmail: 'excluded.captain@example.com', captainPhone: '9876500052', captainConsent: true, referralCode: approved.referral_code, fee: 999, orderId: 'order_excluded_1', provider: 'razorpay', participants: [{ name: 'Excluded Captain', email: 'excluded.captain@example.com', phone: '9876500052', isCaptain: true }] });
  await db.markPaymentSuccess({ orderId: 'order_excluded_1' });
  assert.equal((await db.getQualifiedReferrals(approved.referral_code)).length, 1);
  await db.setReferralExclusion(team.team_id, 'Duplicate registration confirmed by operations', 'admin-user');
  assert.equal((await db.getQualifiedReferrals(approved.referral_code)).length, 0);
  assert.equal((await db.getAllAmbassadors()).find((item) => item.id === ambassador.id).paidCount, 0);
  const [record] = await db.getReferralExclusionRecords();
  assert.equal(record.excluded_by, 'admin-user');
  await db.setReferralExclusion(team.team_id, '', 'admin-user-2', false);
  assert.equal((await db.getQualifiedReferrals(approved.referral_code)).length, 1);
});

test('Frozen ambassador standings remain unchanged after later source-data changes', async () => {
  const db = new DatabaseService(testEnv);
  mockStorage.config.referrals_contest_end_at = '2026-11-01T00:00:00.000Z';
  const ambassador = await db.createAmbassadorApplication({ name: 'Frozen Name', email: 'frozen.name@example.com', phone: '9876500061', college: 'Frozen College', type: 'student_ambassador' });
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  const frozen = await db.freezeAmbassadorStandings('2026', 'admin-freezer');
  assert.equal(frozen.length, 2);
  await db.updateAmbassadorStatus(ambassador.id, 'disqualified', { notes: 'Post-freeze review' });
  const board = await db.getAmbassadorLeaderboard('2026');
  assert.equal(board.finalized, true);
  assert.equal(board.studentAmbassadors[0].name, 'Frozen Name');
});

test('Public ambassador leaderboard exposes only approved display fields and never contact or squad details', async () => {
  const db = new DatabaseService(testEnv);
  const ambassador = await db.createAmbassadorApplication({ name: 'Public Display', email: 'private.email@example.com', phone: '9876500071', college: 'Public College', type: 'student_ambassador' });
  await db.updateAmbassadorStatus(ambassador.id, 'approved');
  const response = await ambassadorsRouter.fetch(new Request('http://localhost/leaderboard'), testEnv);
  const payload = await response.json();
  const rows = [...payload.studentAmbassadors, ...payload.influencers];
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['college', 'milestoneBadges', 'name', 'paidCount', 'rank']);
  const serialized = JSON.stringify(payload).toLowerCase();
  for (const forbidden of ['private.email@example.com', '9876500071', 'referralcode', 'captainemail', 'squadname', 'teamname']) assert.equal(serialized.includes(forbidden), false, `${forbidden} must not appear in public leaderboard response`);
});

test('Open squad recognition uses the configured threshold, shows only paid opted-in squads, and blocks reward claims until paid', async () => {
  const db = new DatabaseService(testEnv);
  mockStorage.config.public_top_referring_squads_enabled = true;
  mockStorage.config.referrals_top_squad_threshold = 1;
  const captainSignup = await db.signUpUser({
    email: 'opt.captain@example.com',
    password: 'captain-password-123',
    fullName: 'Opt Captain',
    role: 'captain',
    autoConfirm: true,
  });
  const referrer = await db.createTeamAtomic({ editionSlug: '2026', teamName: 'Opt-In Referrer', problemStatement: 'Open wind', solutionMedium: 'software', captainName: 'Opt Captain', captainEmail: 'opt.captain@example.com', captainPhone: '9876500081', captainConsent: true, fee: 999, orderId: 'order_opt_source', provider: 'razorpay', participants: [{ name: 'Opt Captain', email: 'opt.captain@example.com', phone: '9876500081', isCaptain: true }] });
  assert.equal(mockStorage.teams.find((team) => team.id === referrer.team_id).show_in_top_referrers, true);
  await db.createTeamAtomic({ editionSlug: '2026', teamName: 'Referred Once', problemStatement: 'Open wind', solutionMedium: 'software', captainName: 'New Captain', captainEmail: 'new.captain@example.com', captainPhone: '9876500082', captainConsent: true, referralCode: mockStorage.teams.find((team) => team.id === referrer.team_id).referral_code, fee: 999, orderId: 'order_opt_ref', provider: 'razorpay', participants: [{ name: 'New Captain', email: 'new.captain@example.com', phone: '9876500082', isCaptain: true }] });
  await db.markPaymentSuccess({ orderId: 'order_opt_ref' });

  // While referrer squad itself is still unpaid, referrals are tracked, but rewards & top-referrer listing remain locked.
  const unpaidStats = await db.getSquadReferralStats(referrer.team_id, '2026');
  assert.equal(unpaidStats.paidReferralCount, 1);
  assert.equal(unpaidStats.rewardEligible, false);
  assert.deepEqual((await db.getTopReferringSquads()).squads, []);

  const authHeaders = {
    Authorization: `Bearer mock-jwt-${captainSignup.user.id}`,
    'Content-Type': 'application/json',
  };
  const unpaidOverviewRes = await squadRouter.fetch(new Request('http://localhost/overview', { headers: authHeaders }), testEnv);
  assert.equal(unpaidOverviewRes.status, 200);
  const unpaidOverview = await unpaidOverviewRes.json();
  assert.equal(unpaidOverview.team.paidReferralCount, 1);
  assert.equal(unpaidOverview.team.rewardEligible, false);
  assert.equal(unpaidOverview.team.topReferrer, false);

  const blockedOptInRes = await squadRouter.fetch(
    new Request('http://localhost/referral-preference', {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ showInTopReferrers: true }),
    }),
    testEnv
  );
  assert.equal(blockedOptInRes.status, 403);

  // Once referrer squad completes payment, reward eligibility and Top Referrer recognition unlock.
  await db.markPaymentSuccess({ orderId: 'order_opt_source' });
  const paidStats = await db.getSquadReferralStats(referrer.team_id, '2026');
  assert.equal(paidStats.rewardEligible, true);
  assert.deepEqual((await db.getTopReferringSquads()).squads, [{ teamName: 'Opt-In Referrer', paidCount: 1 }]);

  const paidOverviewRes = await squadRouter.fetch(new Request('http://localhost/overview', { headers: authHeaders }), testEnv);
  assert.equal(paidOverviewRes.status, 200);
  const paidOverview = await paidOverviewRes.json();
  assert.equal(paidOverview.team.rewardEligible, true);
  assert.equal(paidOverview.team.topReferrer, true);

  await db.setSquadPublicReferralPreference(referrer.team_id, false);
  assert.deepEqual((await db.getTopReferringSquads()).squads, []);
});


test('Approved applications supply additive effective grants without changing the primary role', async () => {
  const db = new DatabaseService(testEnv);
  await db.signUpUser({ email: 'dual-role@example.com', password: 'original-password-123', fullName: 'Dual Role', role: 'participant', autoConfirm: true });
  const user = mockStorage.users[0];
  const application = await db.createAmbassadorApplication({ name: 'Dual Role', email: user.email, phone: '9876500042', type: 'student_ambassador' });
  await db.provisionAmbassadorAuthAndGenerateSetupLink(application.id, 'https://vayuthon.genmitra.com/ambassadors/set-password');
  assert.deepEqual(await db.getRoleGrants(user.id), []);
  await db.updateAmbassadorStatus(application.id, 'approved');
  assert.deepEqual(await db.getRoleGrants(user.id), ['ambassador']);
  assert.equal((await db.getProfile(user.id)).role, 'participant');
  assert.equal(mockStorage.users.length, 1);
  const lookup = await adminRouter.fetch(new Request('http://localhost/role-grants?email=dual-role%40example.com', { headers: { Authorization: `Bearer ${testEnv.ADMIN_API_TOKEN}` } }), testEnv);
  assert.equal(lookup.status, 200);
  assert.deepEqual((await lookup.json()).account.grants, ['ambassador']);
  await db.updateAmbassadorStatus(application.id, 'approved');
  assert.deepEqual(await db.getRoleGrants(user.id), ['ambassador']);
  await db.updateAmbassadorStatus(application.id, 'suspended', { notes: 'Test suspension' });
  assert.deepEqual(await db.getRoleGrants(user.id), []);
  assert.equal((await db.getProfile(user.id)).role, 'participant');
  assert.equal(user.banned, false);
  await db.updateAmbassadorStatus(application.id, 'approved');
  assert.deepEqual(await db.getRoleGrants(user.id), ['ambassador']);
});

test('Milestone CSV export neutralizes formula-leading applicant fields', async () => {
  const original = DatabaseService.prototype.getAmbassadorMilestoneEvents;
  DatabaseService.prototype.getAmbassadorMilestoneEvents = async () => [{
    threshold: 5, ambassador: { name: '=1+1', college: '  +1+1', email: 'test@example.com', phone: '9876543210' },
    stillQualifies: true,
  }];
  try {
    const response = await adminRouter.fetch(new Request('http://localhost/referrals/milestones/export', {
      headers: { Authorization: 'Bearer ' + testEnv.ADMIN_API_TOKEN },
    }), testEnv);
    assert.equal(response.status, 200);
    const csv = await response.text();
    assert.ok(csv.includes("\"'=1+1\""));
    assert.ok(csv.includes("\"'  +1+1\""));
    assert.ok(csv.includes('"test@example.com"'));
    assert.ok(csv.includes('"5"'));
  } finally {
    DatabaseService.prototype.getAmbassadorMilestoneEvents = original;
  }
});
