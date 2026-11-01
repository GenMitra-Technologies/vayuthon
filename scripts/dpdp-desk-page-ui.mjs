import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'docs/dpdp/ui-screens';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

for (const width of [390, 1280]) {
  let currentRole = 'onboarder';
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
  });

  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Demo Onboarder',
    email: 'desk@example.test',
    role: 'onboarder',
  };

  await context.addInitScript((u) => {
    if (!localStorage.getItem('vayuthon_token')) {
      localStorage.setItem('vayuthon_user', JSON.stringify(u));
    }
    localStorage.setItem('vayuthon_token', 'mock-session-token');
  }, user);

  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.includes('html5-qrcode') && url.pathname.endsWith('.js')) {
      return route.fulfill({
        contentType: 'text/javascript',
        body: `export class Html5Qrcode{async start(a,b,success){setTimeout(()=>success('22222222-2222-4222-8222-222222222222'),100)}async stop(){}clear(){}}`,
      });
    }

    if (url.pathname.startsWith('/api/')) {
      let data = {
        success: true,
        items: [],
        announcements: [],
        summary: { totalParticipants: 1, checkedInCount: 0 },
      };

      if (url.pathname === '/api/auth/me') {
        data = { success: true, user: { ...user, role: currentRole } };
      }

      if (url.pathname === '/api/onboarder/config') {
        data = { success: true, spotRegistration: { enabled: false } };
      }

      if (url.pathname === '/api/consent/desk/members') {
        data = {
          success: true,
          members: [
            {
              id: 'demo-minor',
              name: 'Demo Participant',
              college: 'Chalapathi High School',
              teamName: 'Demo Builders',
              teamId: 'demo-team',
              email: 'participant@example.test',
              ageCategory: 'minor',
              confirmationStatus: 'pending',
              guardianApproval: { outcome: null, attemptCount: 0 },
            },
            {
              id: 'demo-adult',
              name: 'Taylor Senior',
              college: 'Chalapathi University',
              teamName: 'Alpha Squad',
              teamId: 'alpha-team',
              email: 'taylor@example.test',
              ageCategory: 'adult',
              confirmationStatus: 'pending',
              guardianApproval: null,
            },
          ],
        };
      }

      if (url.pathname === '/api/volunteer/checkin-token') {
        return route.fulfill({
          status: 409,
          json: {
            success: false,
            error: 'Do not admit - see Onboarder desk',
            participantId: 'demo-minor',
          },
        });
      }

      return route.fulfill({ json: data });
    }

    if (!['127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
      return route.abort();
    }
    return route.continue();
  });

  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. New dedicated page /desk/consent with preselected participant
  console.log(`[${width}] Step 1: Navigating to /desk/consent`);
  await page.goto('http://127.0.0.1:4321/desk/consent?id=demo-minor');
  await page.getByRole('heading', { name: 'Desk Consent & Parent Approval', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Parent agreed by call' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}/desk-consent-${width}.png`, fullPage: true });
  console.log(`[${width}] Step 1 complete`);

  // 2. Paper backup method on /desk/consent
  console.log(`[${width}] Step 2: Clicking paper backup`);
  await page.getByRole('button', { name: 'Paper backup', exact: true }).click();
  await page.getByRole('button', { name: 'Parent form received and ID seen', exact: true }).waitFor();
  await page.screenshot({ path: `${out}/desk-consent-paper-${width}.png`, fullPage: true });
  console.log(`[${width}] Step 2 complete`);

  // 3. Scanner on dashboard with blocked minor showing "Send to Onboarder desk" button
  console.log(`[${width}] Step 3: Navigating to volunteer scanner`);
  currentRole = 'volunteer';
  await page.evaluate((u) => {
    localStorage.setItem('vayuthon_user', JSON.stringify({ ...u, role: 'volunteer' }));
  }, user);
  await page.goto('http://127.0.0.1:4321/dashboard?minor-visual=1#volunteerScan');
  console.log(`[${width}] Step 3: On scanner page`);
  await page.getByRole('button', { name: /Open QR scanner/ }).click();
  console.log(`[${width}] Step 3: Clicked Open QR scanner`);
  await page.getByRole('button', { name: 'Under 18 (13-17)', exact: true }).click();
  console.log(`[${width}] Step 3: Clicked Under 18`);
  await page.getByText('Do not admit - see Onboarder desk', { exact: false }).waitFor();
  await page.getByRole('link', { name: 'Send to Onboarder desk →' }).waitFor();
  await page.screenshot({ path: `${out}/scanner-send-desk-button-${width}.png`, fullPage: true });
  console.log(`[${width}] Step 3 complete`);

  // 4. Onboarder desk on dashboard showing link to dedicated /desk/consent page
  console.log(`[${width}] Step 4: Navigating to onboarder desk link`);
  currentRole = 'onboarder';
  await page.evaluate((u) => {
    localStorage.setItem('vayuthon_user', JSON.stringify({ ...u, role: 'onboarder' }));
  }, user);
  await page.goto('http://127.0.0.1:4321/dashboard#onboarder');
  await page.getByRole('link', { name: 'Open Desk Consent Station →' }).waitFor();
  await page.screenshot({ path: `${out}/onboarder-desk-link-${width}.png`, fullPage: true });
  console.log(`[${width}] Step 4 complete`);

  await context.close();
}

await writeFile(`${out}/desk-page-browser-errors.json`, JSON.stringify(errors, null, 2));
await browser.close();

if (errors.length) {
  console.error('Errors encountered:', errors);
  throw new Error('Browser errors during screenshot capture');
}

console.log('All screenshots captured successfully!');
