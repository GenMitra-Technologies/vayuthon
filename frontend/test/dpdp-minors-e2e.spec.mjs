import { test, expect } from '@playwright/test';

const base = 'http://localhost:4321';

test.use({ launchOptions: { channel: 'chrome' } });

test('Full minors flow: mark minor at scanner -> follow link to /desk/consent -> approve by call -> re-scan -> check in', async ({ page }) => {
  const participant = {
    id: 'p-minor-1',
    name: 'Rohan Sharma',
    college: 'Guntur High School',
    team_id: 'team-alpha',
    teamName: 'Squad Alpha',
    checkin_token: '11111111-1111-4111-8111-111111111111',
    age_category: 'adult',
    checked_in_at: null,
    confirmation_status: 'confirmed',
  };

  let guardianApproval = { outcome: null, attemptCount: 0 };
  let minorCalls = [];
  let currentRole = 'volunteer';
  const firstCheckRelease = Promise.withResolvers();
  const checkDecisions = [];

  await page.addInitScript(() => {
    window.fixtureBuilderCountReads = 0;
    const fetch = window.fetch;
    window.fetch = (...args) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : args[0], location.href);
      if (url.pathname === '/api/volunteer/roster' && url.searchParams.get('summary') === 'true') {
        window.fixtureBuilderCountReads++;
      }
      return fetch.apply(window, args);
    };
    localStorage.setItem('vayuthon_token', 'test-token');
    if (!localStorage.getItem('vayuthon_user')) {
      localStorage.setItem('vayuthon_user', JSON.stringify({
        id: 'staff-1',
        role: 'volunteer',
        fullName: 'Staff User',
        email: 'staff@test.local',
      }));
    }
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname.includes('html5-qrcode') && url.pathname.endsWith('.js')) {
      return route.fulfill({
        contentType: 'text/javascript',
        body: `export class Html5Qrcode {
          async start(a, b, success) {
            setTimeout(() => success('${participant.checkin_token}'), 50);
          }
          async stop() {}
          clear() {}
        }`,
      });
    }

    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/auth/me') {
        return route.fulfill({
          json: {
            success: true,
            user: { id: 'staff-1', role: currentRole, profileComplete: true, fullName: 'Staff User', email: 'staff@test.local' },
          },
        });
      }

      if (url.pathname === '/api/config') {
        return route.fulfill({
          json: {
            success: true,
            config: {
              edition_slug: '2026',
              event_date: '2026-12-19',
              duration_hours: 24,
            },
          },
        });
      }

      if (url.pathname === '/api/volunteer/roster' && url.searchParams.get('summary') === 'true') {
        return route.fulfill({ json: { success: true, totalParticipants: 1, checkedInCount: 0, pendingCount: 1 } });
      }

      if (url.pathname === '/api/volunteer/checkin-token') {
        const body = JSON.parse(request.postData() || '{}');
        checkDecisions.push(body.ageDecision);
        if (checkDecisions.length === 1) await firstCheckRelease.promise;
        if (body.ageDecision === 'minor') {
          participant.age_category = 'minor';
        }

        if (participant.age_category === 'minor' && guardianApproval.outcome !== 'agreed') {
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              code: 'PARENT_FORM_REQUIRED',
              error: 'Do not admit - see Onboarder desk',
              participantId: participant.id,
            },
          });
        }

        participant.checked_in_at = new Date().toISOString();
        return route.fulfill({
          status: 200,
          json: {
            success: true,
            participant: {
              id: participant.id,
              name: participant.name,
              college: participant.college,
              checkedInAt: participant.checked_in_at,
              confirmationStatus: participant.confirmation_status,
            },
          },
        });
      }

      if (url.pathname === '/api/consent/desk/members') {
        return route.fulfill({
          json: {
            success: true,
            members: [
              {
                id: participant.id,
                name: participant.name,
                email: 'rohan@test.local',
                college: participant.college,
                teamId: participant.team_id,
                teamName: participant.teamName,
                edition: '2026',
                ageCategory: participant.age_category,
                under13FlaggedAt: null,
                confirmationStatus: 'confirmed',
                guardianApproval: participant.age_category === 'minor' ? guardianApproval : null,
                callHistory: minorCalls,
              },
            ],
            minorCounts: {
              minorWaiting: participant.age_category === 'minor' && guardianApproval.outcome !== 'agreed' ? 1 : 0,
              approvedCall: guardianApproval.outcome === 'agreed' ? 1 : 0,
              approvedPaper: 0,
              refusedNoAnswer: 0,
              under13Flagged: 0,
            },
          },
        });
      }

      if (url.pathname.includes('/parent-approval')) {
        const body = JSON.parse(request.postData() || '{}');
        guardianApproval = {
          outcome: 'agreed',
          attemptCount: 0,
          method: 'call',
          maskedPhone: '98••••••21',
          hasPhone: true,
          callId: 'call-1',
        };
        minorCalls.push({
          id: 'call-1',
          method: 'call',
          outcome: 'agreed',
          attemptCount: 1,
          onboarderName: 'Onboarder Desk Staff',
          createdAt: new Date().toISOString(),
          maskedPhone: '98••••••21',
          hasPhone: true,
          parentName: body.parentName,
          relationship: body.relationship,
        });
        return route.fulfill({
          json: {
            success: true,
            result: {
              id: 'call-1',
              outcome: 'agreed',
              method: 'call',
              parent_name: body.parentName,
              parent_phone: '98••••••21',
              masked_phone: '98••••••21',
              has_phone: true,
            },
          },
        });
      }

      return route.fulfill({ json: { success: true } });
    }

    return route.continue();
  });

  // 1. Visit Dashboard Volunteer Scanner
  await page.goto(`${base}/dashboard#volunteerScan`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  // 2. Open QR scanner to simulate scan of participant check-in pass
  const openScannerBtn = page.getByRole('button', { name: /Open QR scanner/i });
  await expect(openScannerBtn).toBeVisible({ timeout: 10000 });
  await openScannerBtn.click();

  // 3. Scanner asks for age decision -> choose "Under 18 (13-17)"
  const under18Btn = page.getByRole('button', { name: 'Under 18 (13-17)' });
  await expect(under18Btn).toBeVisible({ timeout: 5000 });
  try {
    await under18Btn.click();
    const choices = page.getByRole('region', { name: 'Entrance age check' });
    await expect(choices.getByRole('button', { name: '18 or older' })).toBeDisabled();
    await expect(under18Btn).toBeDisabled();
    await expect(choices.getByRole('button', { name: 'Under 13 - not eligible' })).toBeDisabled();
    await expect.poll(() => checkDecisions).toEqual(['minor']);
  } finally {
    firstCheckRelease.resolve();
  }

  // 4. Scanner error displayed with "Send to Onboarder desk →"
  const deskLink = page.getByRole('link', { name: /Send to Onboarder desk/i });
  await expect(deskLink).toBeVisible({ timeout: 5000 });
  expect(await deskLink.getAttribute('href')).toContain('/desk/consent?id=p-minor-1');

  // 5. Switch to onboarder staff role and open /desk/consent with preselected participant
  currentRole = 'onboarder';
  await page.evaluate(() => {
    localStorage.setItem('vayuthon_user', JSON.stringify({
      id: 'staff-1',
      role: 'onboarder',
      fullName: 'Onboarder Staff',
      email: 'onboarder@test.local',
    }));
  });
  await deskLink.click();
  await page.waitForURL('**/desk/consent?id=p-minor-1');
  const recordHeading = page.getByRole('heading', { name: 'Guardian verification for Rohan Sharma' });
  await expect(recordHeading).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Guardian approval queue' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to guardian queue' }).click();
  await expect(page.getByRole('heading', { name: 'Guardian approval queue' })).toBeFocused();
  await expect(page.getByPlaceholder('Full name as stated on call')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open guardian record for Rohan Sharma' }).click();
  await expect(recordHeading).toBeFocused();

  // 6. Fill parent approval call details
  const nameInput = page.getByPlaceholder("Full name as stated on call");
  await expect(nameInput).toBeVisible({ timeout: 5000 });
  await nameInput.fill('Sunita Sharma');

  const relInput = page.getByPlaceholder("Mother, Father, Legal Guardian");
  await relInput.fill('Mother');

  const phoneInput = page.getByPlaceholder("e.g. 9876543210");
  await phoneInput.fill('9876543221');

  const confirmCheck = page.locator('input[type="checkbox"]').first();
  await confirmCheck.check();

  // 7. Click "Parent agreed by call"
  const agreeBtn = page.getByRole('button', { name: 'Parent agreed by call' });
  await expect(agreeBtn).toBeEnabled();
  await agreeBtn.click();

  // 8. Confirm parent approval status is visible
  await expect(page.getByText('Parent approval confirmed')).toBeVisible({ timeout: 5000 });

  // 9. Switch back to volunteer and re-scan at volunteer station
  currentRole = 'volunteer';
  await page.evaluate(() => {
    localStorage.setItem('vayuthon_user', JSON.stringify({
      id: 'staff-1',
      role: 'volunteer',
      fullName: 'Volunteer Staff',
      email: 'volunteer@test.local',
    }));
  });
  await page.goto(`${base}/dashboard?volunteer-rescan=1#volunteerScan`, { waitUntil: 'domcontentloaded' });
  const reOpenScannerBtn = page.getByRole('button', { name: /Open QR scanner/i });
  await expect(reOpenScannerBtn).toBeVisible({ timeout: 10000 });
  await reOpenScannerBtn.click();

  // Scanner confirms physical ID age check -> select "Under 18 (13-17)"
  const reUnder18Btn = page.getByRole('button', { name: 'Under 18 (13-17)' });
  await expect(reUnder18Btn).toBeVisible({ timeout: 5000 });
  const countReads = () => page.evaluate(() => window.fixtureBuilderCountReads);
  await expect.poll(countReads).toBeGreaterThan(0);
  const countReadsBeforeScan = await countReads();
  await reUnder18Btn.click();

  // 10. A confirmed record gets no pending-consent warning or extra builder-count read.
  await expect(page.getByText(/Check-in confirmed successfully!$/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText('Consent confirmation is still pending.', { exact: false })).toHaveCount(0);
  expect(participant.checked_in_at).toBeTruthy();
  expect(checkDecisions).toEqual(['minor', 'minor']);
  expect(await countReads()).toBe(countReadsBeforeScan);

  // A successful arrival can still have a genuinely pending separate consent status.
  participant.confirmation_status = 'pending';
  await reOpenScannerBtn.click();
  await reUnder18Btn.click();
  await expect(page.getByText(/Check-in confirmed successfully! Consent confirmation is still pending\.$/)).toBeVisible();
  expect(checkDecisions).toEqual(['minor', 'minor', 'minor']);
  expect(await countReads()).toBe(countReadsBeforeScan);
});

test('Desk staff record a no-QR arrival only after ID and age verification', async ({ page }) => {
  const user = { id: 'desk-1', role: 'onboarder', profileComplete: true, fullName: 'Desk Staff', email: 'desk@example.test' };
  const member = {
    id: '11111111-1111-4111-8111-111111111111', name: 'Avery Builder',
    teamName: 'Squad Alpha', squadCode: 'VAYU26-SQ-0001', teamStatus: 'confirmed',
    ageCategory: 'adult', checkedInAt: null, confirmationStatus: 'confirmed',
  };
  const writes = [];
  await page.addInitScript((staff) => {
    localStorage.setItem('vayuthon_token', 'test-token');
    localStorage.setItem('vayuthon_user', JSON.stringify(staff));
  }, user);
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (path === '/api/consent/desk/members') return route.fulfill({ json: { success: true, members: [member] } });
    if (path === `/api/consent/desk/${member.id}/check-in`) {
      writes.push(route.request().postDataJSON());
      member.checkedInAt = '2026-12-19T03:00:00Z';
      return route.fulfill({ json: { success: true, checkedInAt: member.checkedInAt, confirmationStatus: 'confirmed' } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${base}/desk/consent`);
  await page.getByLabel('Search participant by name, email, or squad').fill(member.squadCode);
  await page.getByRole('button', { name: 'Check in Avery Builder from Squad Alpha' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm in-person check-in' });
  const submit = dialog.getByRole('button', { name: 'Confirm check-in' });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Verified age').selectOption('adult');
  await submit.click();
  await expect(page.getByText('Check-in recorded for Avery Builder.')).toBeVisible();
  await expect(page.getByText('Already checked in')).toBeVisible();
  expect(writes).toEqual([{ photoIdChecked: true, verifiedAge: 'adult' }]);
});

test('Volunteer scanner opens no-QR check-in on demand and records a verified arrival', async ({ page }) => {
  const user = { id: 'volunteer-demo', role: 'volunteer', profileComplete: true, fullName: 'Volunteer Demo', email: 'volunteer@example.test' };
  const builder = { id: '11111111-1111-4111-8111-111111111111', name: 'Avery Builder', teamName: 'Squad Alpha', squadCode: 'VAYU26-SQ-0001', checkedInAt: null };
  let rosterReads = 0;
  let posted = null;
  await page.addInitScript(staff => {
    localStorage.setItem('vayuthon_token', 'test-token');
    localStorage.setItem('vayuthon_user', JSON.stringify(staff));
  }, user);
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (path === '/api/volunteer/no-qr/roster') {
      rosterReads++;
      return route.fulfill({ json: { success: true, participants: [builder] } });
    }
    if (path === `/api/volunteer/no-qr/${builder.id}`) {
      posted = route.request().postDataJSON();
      return route.fulfill({ json: { success: true, checkedInAt: '2026-12-19T03:00:00Z', confirmationStatus: 'confirmed' } });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${base}/dashboard#volunteerScan`);
  const open = page.getByRole('button', { name: 'Check in without a QR' });
  await expect(open).toBeVisible();
  expect(rosterReads).toBe(0);
  await open.click();
  await page.getByLabel('Search builder by name, squad, or squad ID').fill(builder.squadCode);
  await page.getByRole('button', { name: 'Check in Avery Builder from Squad Alpha' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm in-person check-in' });
  const submit = dialog.getByRole('button', { name: 'Confirm check-in' });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await dialog.getByLabel('Verified age').selectOption('adult');
  await submit.click();
  await expect(page.getByText('Check-in recorded for Avery Builder.')).toBeVisible();
  await expect(page.getByText('Already checked in')).toBeVisible();
  expect(posted).toEqual({ photoIdChecked: true, verifiedAge: 'adult' });
  expect(rosterReads).toBe(1);
});
