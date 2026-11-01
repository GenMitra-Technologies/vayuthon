import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'docs/dpdp/ui-screens';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

const mockMinorCalls = [
  {
    id: 'call-1',
    method: 'call',
    outcome: 'no_answer',
    attemptCount: 1,
    onboarderName: 'Desk Staff Alpha',
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    maskedPhone: '98••••••21',
    hasPhone: true,
    parentName: 'Sunita Sharma',
    relationship: 'Mother',
    notes: 'No answer on first ring',
  },
  {
    id: 'call-2',
    method: 'call',
    outcome: 'agreed',
    attemptCount: 2,
    onboarderName: 'Desk Staff Beta',
    createdAt: new Date().toISOString(),
    maskedPhone: '98••••••21',
    hasPhone: true,
    parentName: 'Sunita Sharma',
    relationship: 'Mother',
    notes: 'Parent confirmed over call',
  },
];

const mockMembers = [
  {
    id: 'demo-minor',
    name: 'Rohan Sharma',
    email: 'rohan@example.test',
    college: 'Chalapathi High School',
    teamName: 'Cyber Pioneers',
    teamId: 'team-cyber',
    edition: '2026',
    ageCategory: 'minor',
    confirmationStatus: 'confirmed',
    guardianVerifiedInPersonAt: new Date().toISOString(),
    guardianApproval: {
      outcome: 'agreed',
      method: 'call',
      parentName: 'Sunita Sharma',
      maskedPhone: '98••••••21',
      hasPhone: true,
      callId: 'call-2',
      attemptCount: 2,
    },
    callHistory: mockMinorCalls,
  },
  {
    id: 'demo-adult',
    name: 'Ananya Rao',
    email: 'ananya@example.test',
    college: 'Chalapathi University',
    teamName: 'Cyber Pioneers',
    teamId: 'team-cyber',
    edition: '2026',
    ageCategory: 'adult',
    confirmationStatus: 'confirmed',
    guardianApproval: null,
    callHistory: [],
  },
];

const mockMinorCounts = {
  minorWaiting: 1,
  approvedCall: 2,
  approvedPaper: 1,
  refusedNoAnswer: 1,
  under13Flagged: 1,
};

function setupRoutes(context, role) {
  return context.route('**/*', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.includes('html5-qrcode') && url.pathname.endsWith('.js')) {
      return route.fulfill({
        contentType: 'text/javascript',
        body: `export class Html5Qrcode{async start(a,b,success){setTimeout(()=>success('demo-token'),100)}async stop(){}clear(){}}`,
      });
    }

    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/auth/me') {
        return route.fulfill({
          json: {
            success: true,
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              fullName: role === 'admin' ? 'Demo Admin' : 'Desk Staff Officer',
              email: `${role}@example.test`,
              role,
            },
          },
        });
      }

      if (url.pathname === '/api/config') {
        return route.fulfill({
          json: { success: true, config: { edition_slug: '2026', event_date: '2026-12-19', duration_hours: 24 } },
        });
      }

      if (url.pathname === '/api/onboarder/config') {
        return route.fulfill({ json: { success: true, spotRegistration: { enabled: false } } });
      }

      if (url.pathname === '/api/admin/users') {
        return route.fulfill({ json: { success: true, users: [] } });
      }

      if (url.pathname === '/api/admin/registrations') {
        return route.fulfill({ json: { success: true, teams: [] } });
      }

      if (url.pathname === '/api/consent/desk/members') {
        return route.fulfill({
          json: {
            success: true,
            members: mockMembers,
            minorCounts: mockMinorCounts,
          },
        });
      }

      if (url.pathname === '/api/admin/consent/members') {
        return route.fulfill({
          json: {
            success: true,
            members: mockMembers,
            pendingByTeam: { 'team-cyber': 0 },
            minorReport: { minors: 1, parentFormVerified: 1, under13Flagged: 0 },
            minorCounts: mockMinorCounts,
          },
        });
      }

      if (url.pathname.includes('/reveal-phone')) {
        return route.fulfill({
          json: {
            success: true,
            callId: 'call-2',
            phone: '+91 98765 43221',
            revealedAt: new Date().toISOString(),
          },
        });
      }

      return route.fulfill({ json: { success: true } });
    }

    if (!['127.0.0.1', 'localhost', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
      return route.abort();
    }
    return route.continue();
  });
}

for (const width of [390, 1280]) {
  // 1. Onboarder Desk context for /desk/consent
  const deskContext = await browser.newContext({
    viewport: { width, height: 950 },
    reducedMotion: 'reduce',
  });

  await deskContext.addInitScript(() => {
    localStorage.setItem('vayuthon_token', 'mock-session-token');
    localStorage.setItem(
      'vayuthon_user',
      JSON.stringify({
        id: '11111111-1111-4111-8111-111111111111',
        fullName: 'Desk Staff Officer',
        email: 'onboarder@example.test',
        role: 'onboarder',
      })
    );
  });
  await setupRoutes(deskContext, 'onboarder');

  const deskPage = await deskContext.newPage();
  deskPage.on('pageerror', (e) => errors.push(e.message));

  console.log(`[${width}] Navigating to /desk/consent`);
  await deskPage.goto('http://localhost:4321/desk/consent?id=demo-minor');
  await deskPage.getByText('Minor Status Counts & Filters').waitFor();
  await deskPage.getByText('Call & Verification History').waitFor();
  await deskPage.evaluate(() => document.fonts.ready);
  await deskPage.screenshot({ path: `${out}/after-m2-desk-consent-${width}.png`, fullPage: true });

  console.log(`[${width}] Clicking Reveal button`);
  const revealBtn = deskPage.getByRole('button', { name: 'Reveal', exact: true }).first();
  if (await revealBtn.isVisible()) {
    await revealBtn.click();
    await deskPage.getByText('(Revealed - audited)').first().waitFor();
    await deskPage.screenshot({ path: `${out}/after-m2-desk-revealed-${width}.png`, fullPage: true });
  }
  await deskContext.close();

  // 2. Admin context for Admin Consent Panel
  const adminContext = await browser.newContext({
    viewport: { width, height: 950 },
    reducedMotion: 'reduce',
  });

  await adminContext.addInitScript(() => {
    localStorage.setItem('vayuthon_token', 'mock-session-token');
    localStorage.setItem('vayuthon_admin_subview', 'squads');
    localStorage.setItem(
      'vayuthon_user',
      JSON.stringify({
        id: '11111111-1111-4111-8111-111111111111',
        fullName: 'Demo Admin',
        email: 'admin@example.test',
        role: 'admin',
      })
    );
  });
  await setupRoutes(adminContext, 'admin');

  const adminPage = await adminContext.newPage();
  adminPage.on('pageerror', (e) => errors.push(e.message));

  console.log(`[${width}] Navigating to Admin Squads Panel`);
  await adminPage.goto('http://localhost:4321/dashboard#admin/squads');
  await adminPage.getByRole('heading', { name: 'Teams & Participants' }).waitFor();
  await adminPage.getByRole('link', { name: 'Desk Consent ↗' }).waitFor();
  await adminPage.evaluate(() => document.fonts.ready);
  await adminPage.screenshot({ path: `${out}/after-admin-squads-clean-${width}.png`, fullPage: true });
  await adminContext.close();
}

await writeFile(`${out}/after-m2-browser-errors.json`, JSON.stringify(errors, null, 2));
await browser.close();

if (errors.length) {
  console.error('Errors encountered:', errors);
  throw new Error('Browser errors during M2 screenshot capture');
}

console.log('M2 screenshots captured successfully!');
