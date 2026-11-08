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

const testEnv = {
  EDITION_SLUG: '2026',
  USE_MOCK_STORAGE: 'true',
  ALLOW_MOCK_FOR_TESTS: 'true',
  CONSENT_HASH_SALT: 'test-consent-salt',
  PUBLIC_SITE_URL: 'https://vayuthon.com',
  ADMIN_API_TOKEN: 'super_secret_admin_token_2026_xyz',
};

test.beforeEach(() => {
  mockStorage.teams = [];
  mockStorage.participants = [];
  mockStorage.payments = [];
  mockStorage.ambassadors = [];
  mockStorage.sentEmails = [];
  mockStorage.config.status = 'REGISTRATION_OPEN';
  mockStorage.config.public_checkout_enabled = true;
  mockStorage.config.referrals_enabled = true;
  mockStorage.config.referrals_contest_end_at = null;
  mockStorage.config.referrals_milestone_thresholds = [5, 10, 20];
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
  assert.ok(waMsg.includes('₹999 per squad, lunch and dinner included'));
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
  await db.markPaymentRefunded('order_child_b');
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
        referrals_milestone_thresholds: [10, 25, 50],
      }),
    }),
    testEnv
  );
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  assert.equal(patchJson.config.referrals_enabled, false);
  assert.deepEqual(patchJson.config.referrals_milestone_thresholds, [10, 25, 50]);

  // CSV Export
  const exportRes = await adminRouter.fetch(new Request('http://localhost/referrals/export', { headers: adminHeaders }), testEnv);
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.headers.get('Content-Type')?.includes('text/csv'));
  const csv = await exportRes.text();
  assert.ok(csv.includes('Ambassador ID,Name,Email'));
  assert.ok(csv.includes('Admin Test Ambassador'));
});
