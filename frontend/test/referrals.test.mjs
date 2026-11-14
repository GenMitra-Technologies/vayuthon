import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VAYUTHON_REF_KEY,
  REF_COOKIE_MAX_AGE_SECONDS,
  EVENT_NAME,
  EVENT_DATES,
  REGISTRATION_PRICE_TEXT,
  buildReferralLink,
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
  generateSquadReferralCode,
  generateAmbassadorCode,
  calculateMilestones,
  normalizeReferralMilestones,
  detectSuspiciousPatterns,
} from '../../shared/referrals.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

test('Referral share message contains event name, dates and both plan prices', () => {
  const code = 'SQ-A1B2C3';
  const link = buildReferralLink(code, 'https://vayuthon.genmitra.com');
  const msg = buildWhatsAppShareMessage(link);

  assert.ok(msg.includes('VAYUTHON 2026'), 'Message must contain event name VAYUTHON 2026');
  assert.ok(msg.includes('19-20 Dec 2026'), 'Message must contain dates 19-20 Dec 2026');
  assert.ok(
    msg.includes('Team Pass ₹499 per team or Team Pass + Meals ₹1,199 per team'),
    'Message must contain both fixed per-team plan prices'
  );
  assert.ok(msg.includes(link), 'Message must include referral link');

  const shareUrl = buildWhatsAppShareUrl(link);
  assert.ok(shareUrl.startsWith('https://wa.me/?text='), 'Share URL must be a WhatsApp API send link');
  assert.ok(shareUrl.includes(encodeURIComponent('Team Pass ₹499 per team or Team Pass + Meals ₹1,199 per team')));
});

test('Cookie and localStorage attribution key and 30-day retention constant', () => {
  assert.equal(VAYUTHON_REF_KEY, 'vayuthon_ref');
  // 30 days = 30 * 24 * 60 * 60 = 2592000 seconds
  assert.equal(REF_COOKIE_MAX_AGE_SECONDS, 2592000);
});

test('Referral code generator format standards', () => {
  const squadCode = generateSquadReferralCode();
  assert.match(squadCode, /^SQ-[A-Z0-9]{6}$/);

  const ambCode = generateAmbassadorCode('student_ambassador');
  assert.match(ambCode, /^AMB-[A-Z0-9]{6}$/);

  const infCode = generateAmbassadorCode('influencer');
  assert.match(infCode, /^INF-[A-Z0-9]{6}$/);
});

test('Milestone calculations evaluate thresholds accurately', () => {
  const thresholds = [5, 10, 20];
  const milestones = calculateMilestones(7, thresholds);

  assert.equal(milestones.length, 3);
  assert.equal(milestones[0].target, 5);
  assert.equal(milestones[0].reached, true);
  assert.equal(milestones[0].remaining, 0);
  assert.equal(milestones[1].target, 10);
  assert.equal(milestones[1].reached, false);
  assert.equal(milestones[1].remaining, 3);
  assert.equal(milestones[2].target, 20);
  assert.equal(milestones[2].reached, false);
  assert.equal(milestones[2].remaining, 13);
});

test('Legacy numeric milestone settings normalize to blank reward labels', () => {
  assert.deepEqual(normalizeReferralMilestones([5, 10, 20]), [
    { threshold: 5, reward_label: '' },
    { threshold: 10, reward_label: '' },
    { threshold: 20, reward_label: '' },
  ]);
  assert.deepEqual(normalizeReferralMilestones([{ threshold: 3, reward_label: 'Badge' }]), [{ threshold: 3, reward_label: 'Badge' }]);
});

test('Squad and registration success referral links use the configured site URL, never the current browser origin', () => {
  const squadReferrals = fs.readFileSync(path.join(frontendRoot, 'src/components/dashboard/sidebar/SquadReferralsWorkspace.tsx'), 'utf8');
  const success = fs.readFileSync(path.join(frontendRoot, 'src/components/registration/RegistrationSuccess.tsx'), 'utf8');
  const privateDashboard = fs.readFileSync(path.join(frontendRoot, 'src/components/ambassadors/AmbassadorDashboard.tsx'), 'utf8');
  assert.match(squadReferrals, /buildReferralLink\(squadRefCode, siteUrl\)/);
  assert.match(success, /buildReferralLink\(data\.referralCode, siteUrl\)/);
  assert.doesNotMatch(squadReferrals, /buildReferralLink\([^\n]*window\.location\.origin/);
  assert.doesNotMatch(success, /buildReferralLink\([^\n]*window\.location\.origin/);
  assert.match(privateDashboard, /data\.referralLink/);
});

test('Ambassador contest rules contain no square-bracket placeholders', () => {
  const rules = fs.readFileSync(path.join(frontendRoot, 'src/pages/ambassadors/rules.astro'), 'utf8');
  assert.doesNotMatch(rules, /\[[^\]]*\]/, 'Rules page must not contain square-bracket placeholder text');
});

test('Suspicious pattern detection flags shared payers, phones and private email domains', () => {
  const normalSquads = [
    { id: '1', teamName: 'Alpha', captainName: 'A', captainEmail: 'a@gmail.com', captainPhone: '9876543210', payerEmail: 'a@gmail.com', status: 'confirmed' },
    { id: '2', teamName: 'Beta', captainName: 'B', captainEmail: 'b@gmail.com', captainPhone: '9876543211', payerEmail: 'b@gmail.com', status: 'confirmed' },
  ];
  const normalFlags = detectSuspiciousPatterns(normalSquads);
  assert.equal(normalFlags.length, 0);

  const suspiciousSquads = [
    { id: '1', teamName: 'Squad 1', captainName: 'S1', captainEmail: 's1@squadcorp.com', captainPhone: '9876543210', payerEmail: 'payer@company.com', status: 'confirmed' },
    { id: '2', teamName: 'Squad 2', captainName: 'S2', captainEmail: 's2@squadcorp.com', captainPhone: '9876543211', payerEmail: 'payer@company.com', status: 'confirmed' },
    { id: '3', teamName: 'Squad 3', captainName: 'S3', captainEmail: 's3@squadcorp.com', captainPhone: '9876543212', payerEmail: 'payer@company.com', status: 'confirmed' },
  ];
  const flags = detectSuspiciousPatterns(suspiciousSquads);
  assert.ok(flags.some((f) => f.includes('Multiple squads (3) funded by the same payer (payer@company.com)')));
  assert.ok(flags.some((f) => f.includes('High concentration (3 squads) from private domain @squadcorp.com')));
});

test('Public Astro layout captures ?ref=CODE for 30 days', () => {
  const layoutPath = path.join(frontendRoot, 'src/layouts/Layout.astro');
  const layoutContent = fs.readFileSync(layoutPath, 'utf8');

  assert.ok(layoutContent.includes('vayuthon_ref'), 'Layout must reference vayuthon_ref');
  assert.ok(layoutContent.includes('localStorage.setItem'), 'Layout must persist ref code in localStorage');
  assert.ok(layoutContent.includes('30 * 24 * 60 * 60') || layoutContent.includes('2592000'), 'Layout must set cookie max-age to 30 days');
});

test('Public ambassador page /ambassadors exists and mounts AmbassadorPortal', () => {
  const ambassadorPagePath = path.join(frontendRoot, 'src/pages/ambassadors.astro');
  assert.ok(fs.existsSync(ambassadorPagePath), '/ambassadors.astro page must exist');

  const content = fs.readFileSync(ambassadorPagePath, 'utf8');
  assert.ok(content.includes('AmbassadorPortal'), 'Must import AmbassadorPortal');
  assert.ok(content.includes('client:load'), 'Must mount AmbassadorPortal with client:load');
});

test('RegistrationForm and Step1Identity support referral code prefill and override', () => {
  const formPath = path.join(frontendRoot, 'src/components/RegistrationForm.tsx');
  const formContent = fs.readFileSync(formPath, 'utf8');

  assert.ok(formContent.includes('referralCode'), 'RegistrationForm must have referralCode state/field');
  assert.ok(formContent.includes('vayuthon_ref'), 'RegistrationForm must read stored referral cookie/storage');

  const step1Path = path.join(frontendRoot, 'src/components/registration/Step1Identity.tsx');
  const step1Content = fs.readFileSync(step1Path, 'utf8');
  assert.ok(step1Content.includes('referralCode'), 'Step1Identity must render referralCode prop');
  assert.ok(step1Content.includes('REFERRAL CODE'), 'Step1Identity must render Referral Code input label');
});

test('Open Innovation registration hides theme selection and uses simple solution-medium labels', () => {
  const step1 = fs.readFileSync(path.join(frontendRoot, 'src/components/registration/Step1Identity.tsx'), 'utf8');
  const registrationForm = fs.readFileSync(path.join(frontendRoot, 'src/components/RegistrationForm.tsx'), 'utf8');
  assert.doesNotMatch(step1, /HACKATHON THEME|setTheme\(/);
  assert.match(step1, />Software<\/option>/);
  assert.match(step1, />Hardware<\/option>/);
  assert.match(step1, />Hybrid \(Software \+ Hardware\)<\/option>/);
  assert.match(step1, /<option value="deeptech_other">Other<\/option>/);
  assert.match(registrationForm, /const \[theme, setTheme\] = useState\('Open Innovation'\)/);
});

test('Payment confirmation page includes referral sharing prompt', () => {
  const successPath = path.join(frontendRoot, 'src/components/registration/RegistrationSuccess.tsx');
  const successContent = fs.readFileSync(successPath, 'utf8');

  assert.ok(successContent.includes('Share VAYUTHON 2026') || successContent.includes('INVITE OTHER SQUADS'), 'Must render referral share section');
  assert.ok(successContent.includes('buildWhatsAppShareUrl'), 'Must provide WhatsApp share button');
  assert.ok(successContent.includes('Copy'), 'Must provide link copy button');
});

test('SquadReferralsWorkspace page displays squad referral code, link, paid count and WhatsApp share with Refer a Squad navigation', () => {
  const referralsWorkspacePath = path.join(frontendRoot, 'src/components/dashboard/sidebar/SquadReferralsWorkspace.tsx');
  const referralsContent = fs.readFileSync(referralsWorkspacePath, 'utf8');

  assert.ok(referralsContent.includes('referralCode'), 'SquadReferralsWorkspace must reference referralCode');
  assert.ok(referralsContent.includes('paidReferralCount'), 'SquadReferralsWorkspace must display paidReferralCount');
  assert.ok(referralsContent.includes('Share on WhatsApp'), 'SquadReferralsWorkspace must render Share on WhatsApp button');
  assert.ok(referralsContent.includes('buildWhatsAppShareUrl'), 'SquadReferralsWorkspace must invoke buildWhatsAppShareUrl');
  assert.ok(referralsContent.includes('rewardEligible'), 'SquadReferralsWorkspace must gate squad rewards on registration & payment eligibility');
  assert.ok(referralsContent.includes('Payment Required to Claim Rewards'), 'SquadReferralsWorkspace must warn unpaid squads that rewards cannot be claimed yet');

  const sidebarPath = path.join(frontendRoot, 'src/components/dashboard/DashboardSidebar.tsx');
  const sidebarContent = fs.readFileSync(sidebarPath, 'utf8');
  assert.ok(sidebarContent.includes("'referrals'"), 'DashboardSidebar must route to referrals tab');
  assert.ok(sidebarContent.includes('Refer a Squad'), 'DashboardSidebar must display Refer a Squad');
  assert.match(sidebarContent, /!hasRegisteredSquad[\s\S]*referSquadNavBtn/, 'DashboardSidebar must render Refer a Squad even before registration/payment');

  const appPath = path.join(frontendRoot, 'src/components/DashboardApp.tsx');
  const appContent = fs.readFileSync(appPath, 'utf8');
  assert.ok(appContent.includes('SquadReferralsWorkspace'), 'DashboardApp must render SquadReferralsWorkspace');
  assert.match(appContent, /allowedUnregisteredTabs[^\n]*'referrals'/, 'DashboardApp must allow unregistered builders to open #referrals');
  assert.match(appContent, /allowedUnpaidTabs[^\n]*'referrals'/, 'DashboardApp must allow unpaid squads to open #referrals');

  const hubPath = path.join(frontendRoot, 'src/components/dashboard/sidebar/SquadHub.tsx');
  const hubContent = fs.readFileSync(hubPath, 'utf8');
  assert.ok(!hubContent.includes('SQUAD REFERRAL & INVITATIONS'), 'SquadHub must no longer inline the moved Squad Referral card');
});

test('Admin Dashboard includes Referrals management panel and navigation', () => {
  const sidebarPath = path.join(frontendRoot, 'src/components/dashboard/DashboardSidebar.tsx');
  const sidebarContent = fs.readFileSync(sidebarPath, 'utf8');
  assert.ok(sidebarContent.includes("'referrals'"), 'Sidebar must have referrals subview');

  const adminPanelPath = path.join(frontendRoot, 'src/components/dashboard/sidebar/AdminPanel.tsx');
  const adminPanelContent = fs.readFileSync(adminPanelPath, 'utf8');
  assert.ok(adminPanelContent.includes('AdminReferralsPanel'), 'AdminPanel must mount AdminReferralsPanel');

  const referralsPanelPath = path.join(frontendRoot, 'src/components/dashboard/sidebar/admin/AdminReferralsPanel.tsx');
  assert.ok(fs.existsSync(referralsPanelPath), 'AdminReferralsPanel.tsx must exist');

  const panelContent = fs.readFileSync(referralsPanelPath, 'utf8');
  assert.ok(panelContent.includes('No Contest Cutoff Configured'), 'Admin panel must show visible warning when cutoff is not set');
  assert.ok(panelContent.includes('Active Contest Cutoff'), 'Admin panel must show active contest cutoff when set');
  assert.ok(panelContent.includes('handleResendEmail') || panelContent.includes('resend-email'), 'Admin panel must support resending emails');
});

test('Base URL defaults to https://vayuthon.genmitra.com and no vayuthon.com exists in referral links', async () => {
  const { DEFAULT_SITE_URL } = await import('../../shared/referrals.ts');
  assert.equal(DEFAULT_SITE_URL, 'https://vayuthon.genmitra.com');

  const link = buildReferralLink('AMB-DEMO1');
  assert.equal(link, 'https://vayuthon.genmitra.com/?ref=AMB-DEMO1');
  assert.ok(!link.includes('vayuthon.com'), 'Link must not use bare vayuthon.com');
});
