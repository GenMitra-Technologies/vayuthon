import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond, sessionUser = user) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, sessionUser);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('admin finance links open standalone pages and preserve the payment settings URL', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    return route.fulfill({ json: { success: true, coupons: [], teams: [] } });
  });
  await page.goto(`${origin}/dashboard/#admin/payments`);
  await expect(page.getByRole('heading', { name: 'Payment Methods', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Portal checkout' })).toBeVisible();

  await page.getByRole('button', { name: 'Coupons', exact: true }).click();
  await expect(page).toHaveURL(/#admin\/coupons$/);
  const issueCoupon = page.getByRole('button', { name: 'Issue coupon' });
  await expect(page.getByRole('heading', { name: 'Coupon list' })).toBeVisible();
  await issueCoupon.click();
  const couponDialog = page.getByRole('dialog', { name: 'Issue a squad coupon' });
  await expect(couponDialog.getByRole('textbox', { name: 'Coupon code' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(couponDialog).toHaveCount(0);
  await expect(issueCoupon).toBeFocused();
  await expect(page.getByRole('button', { name: 'Portal checkout' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Plan Upgrades', exact: true }).click();
  await expect(page).toHaveURL(/#admin\/upgrades$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Plan Upgrades', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Coupon list' })).toBeVisible();
});

test('coupon issuance keeps the draft on error and refreshes the queue after retry', async ({ page }) => {
  let attempts = 0;
  const coupon = { id: 'coupon', code: 'VAYU100', discount_type: 'fixed', discount_value: 100, eligibility: 'anyone', is_active: true };
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/coupons' && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({ code: 'VAYU100', discount_value: 100 });
      attempts += 1;
      return attempts === 1
        ? route.fulfill({ status: 503, json: { error: 'Coupon service unavailable.' } })
        : route.fulfill({ json: { success: true, coupon } });
    }
    return route.fulfill({ json: { success: true, coupons: attempts > 1 ? [coupon] : [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/coupons`);
  const issueCoupon = page.getByRole('button', { name: 'Issue coupon' });
  await issueCoupon.click();
  const dialog = page.getByRole('dialog', { name: 'Issue a squad coupon' });
  const code = dialog.getByRole('textbox', { name: 'Coupon code' });
  await code.fill('vayu100');
  await dialog.getByRole('spinbutton', { name: 'Discount value' }).fill('100');
  await dialog.getByRole('button', { name: 'Create coupon' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Coupon service unavailable.');
  await expect(code).toHaveValue('VAYU100');
  await dialog.getByRole('button', { name: 'Create coupon' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(issueCoupon).toBeFocused();
  await expect(page.getByText('VAYU100', { exact: true })).toBeVisible();
});

test('freezing referral standings requires confirmation and can retry inline', async ({ page }) => {
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/referrals/freeze') {
      expect(route.request().postDataJSON()).toEqual({ confirm: true });
      attempts += 1;
      return attempts === 1
        ? route.fulfill({ status: 503, json: { error: 'Standings are temporarily unavailable.' } })
        : route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: { success: true, ambassadors: [], exclusions: [], config: {} } });
  });
  await page.goto(`${origin}/dashboard/#admin/referrals`);
  const trigger = page.getByRole('button', { name: 'Freeze final standings' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Freeze ambassador standings?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(attempts).toBe(0);
  const confirm = dialog.getByRole('button', { name: 'Freeze standings' });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText('Standings are temporarily unavailable.');
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Final standings snapshot created.', { exact: false })).toBeVisible();
  expect(attempts).toBe(2);
});

test('fair play rubric changes require explicit confirmation', async ({ page }) => {
  let locked = false;
  const submissions = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/admin/conduct')) {
      if (route.request().method() === 'POST') {
        submissions.push(route.request().postDataJSON());
        locked = url.pathname !== '/api/admin/conduct/unlock';
        return route.fulfill({ json: { success: true } });
      }
      return route.fulfill({ json: {
        success: true, actorId: user.id, edition: 'test', canUnlockRubric: true,
        settings: { locked, revision: 1, config: { weight: 0, rounds: [], items: [], reasons: [] } },
        uiCopy: {}, teams: [], participants: [], suggestions: [], standings: [], individuals: [], marks: [], audit: [],
      } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/conduct`);
  await page.getByRole('tab', { name: 'Scoring setup', exact: true }).click();
  await page.getByRole('button', { name: 'Lock scoring setup', exact: true }).click();
  const lock = page.getByRole('dialog', { name: 'Lock scoring setup?' });
  await expect(lock.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(submissions).toHaveLength(0);
  await lock.getByRole('button', { name: 'Lock scoring setup' }).click();
  await expect(lock).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Unlock reason' }).fill('Update the judging criteria.');
  await page.getByRole('button', { name: 'Reopen setup and pause scoring' }).click();
  const reopen = page.getByRole('dialog', { name: 'Reopen scoring setup?' });
  expect(submissions).toHaveLength(1);
  await reopen.getByRole('button', { name: 'Reopen scoring setup' }).click();
  await expect(reopen).toHaveCount(0);
  expect(submissions).toEqual([
    { action: 'lock', revision: 1, payload: {} },
    { revision: 1, reason: 'Update the judging criteria.' },
  ]);
});

test('fair play point actions show matching criteria and clear the previous selection', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname !== '/api/admin/conduct') return route.fulfill({ json: { success: true } });
    return route.fulfill({ json: {
      success: true, actorId: user.id, edition: 'test', scoringEnabled: true,
      settings: { locked: true, revision: 1, config: {
        weight: 0, rounds: [{ id: 'opening', label: 'Opening' }],
        items: [
          { id: 'teamwork', label: 'Teamwork', profile: 'detailed', mode: 'award', max: 15 },
          { id: 'late', label: 'Late arrival', profile: 'detailed', mode: 'deduct', max: 10, trigger: 'submission_deadline' },
          { id: 'help', label: 'Help other teams', profile: 'detailed', mode: 'bonus', max: 3 },
        ],
        reasons: [],
      } },
      uiCopy: {}, teams: [], participants: [], suggestions: [], standings: [], individuals: [], marks: [], audit: [],
    } });
  });

  await page.goto(`${origin}/dashboard/#admin/conduct`);
  await expect(page.getByRole('contentinfo')).toBeHidden();
  const deadlineDeductions = page.getByRole('button', { name: 'Apply submission deadline deductions' });
  await expect(deadlineDeductions).toBeHidden();
  await page.getByRole('tab', { name: 'Automatic scoring' }).click();
  await expect(deadlineDeductions).toBeVisible();
  await expect(page.getByText('No automatic suggestions to review.')).toBeVisible();
  await page.getByRole('tab', { name: 'Record scores' }).click();
  await page.getByRole('button', { name: 'View score history' }).click();
  await expect(page.getByRole('tab', { name: 'History & corrections' })).toBeFocused();
  await page.getByRole('tab', { name: 'Record scores' }).click();

  const points = page.getByRole('group', { name: 'Point action' });
  const criterion = page.getByRole('combobox', { name: 'What are you assessing?' });
  await expect(criterion.getByRole('option', { name: /Help other teams.*bonus/ })).toHaveCount(1);
  await expect(criterion.getByRole('option', { name: /Late arrival/ })).toHaveCount(0);
  await criterion.selectOption('teamwork');

  await points.getByRole('button', { name: 'Deduct points' }).click();
  await expect(criterion).toHaveValue('');
  await expect(criterion.getByRole('option', { name: /Teamwork/ })).toHaveCount(0);
  await criterion.selectOption('late');
  await expect(page.getByRole('button', { name: 'Save deduction' })).toBeVisible();

  await points.getByRole('button', { name: 'Award points' }).click();
  await expect(criterion).toHaveValue('');
  await expect(criterion.getByRole('option', { name: /Late arrival/ })).toHaveCount(0);
});

test('college administration and rankings have separate admin destinations', async ({ page }) => {
  const requests = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDashboard(page, (route, url) => {
    requests.push(url.pathname);
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/colleges') {
      if (requests.filter((path) => path === url.pathname).length === 1) {
        return route.fulfill({ status: 503, json: { success: false } });
      }
      return route.fulfill({ json: { success: true, colleges: [{ id: 'college', name: 'Example College' }] } });
    }
    return route.fulfill({ json: { success: true, requests: [], rankings: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/leaderboard`);
  await expect(page.getByRole('heading', { name: 'College Rankings', exact: true })).toBeVisible();
  const rankings = page.getByRole('tablist', { name: 'College ranking sections' });
  await expect(rankings.getByRole('tab', { name: 'Internal Rankings', selected: true })).toBeVisible();
  const rankingScroll = page.getByRole('region', { name: 'Internal college rankings' });
  await expect(rankingScroll.getByRole('table', { name: 'Internal college rankings' })).toBeVisible();
  await rankingScroll.focus();
  await expect(rankingScroll).toBeFocused();
  expect(await rankingScroll.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await expect(rankings.getByRole('tab', { name: 'Awards & Coverage' })).toBeVisible();
  await expect(rankings.getByRole('tab', { name: 'Scoring & Spotlight' })).toBeVisible();
  await expect(rankings.getByRole('tab', { name: 'Audit Log' })).toBeVisible();
  expect(requests).not.toContain('/api/admin/college-contact-requests');

  await page.getByRole('link', { name: 'Open College Directory' }).click();
  await expect(page).toHaveURL(/#admin\/colleges$/);
  await expect(page.getByRole('heading', { name: 'Colleges', exact: true })).toBeVisible();
  const directory = page.getByRole('tablist', { name: 'College administration sections' });
  await expect(directory.getByRole('tab', { name: 'Directory', selected: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load colleges.' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Example College', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => requests.filter((path) => path === '/api/admin/colleges').length).toBe(3);
  await expect(page.getByText('Example College', { exact: true })).toBeVisible();
  await expect(directory.getByRole('tab', { name: 'Partner Pipeline' })).toBeVisible();
  await expect(directory.getByRole('tab', { name: 'Contact & SPOC Requests' })).toBeVisible();
  await expect(directory.getByRole('tab', { name: 'Participant Affiliations' })).toBeVisible();
  const active = directory.getByRole('tab', { name: 'Directory', selected: true });
  await active.focus();
  await active.press('ArrowRight');
  await expect(directory.getByRole('tab', { name: 'Partner Pipeline', selected: true })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Partner Pipeline' })).toBeVisible();
  await expect(rankings).toHaveCount(0);
  await page.goBack();
  await expect(rankings.getByRole('tab', { name: 'Internal Rankings', selected: true })).toBeVisible();
});

test('mobile workspace menu and notification buttons match without shrinking their tap targets', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    return route.fulfill({ json: { success: true, teams: [], summary: {} } });
  });
  await page.goto(`${origin}/dashboard/#admin`);
  const menu = page.getByRole('button', { name: 'Open workspace menu' });
  const bell = page.locator('#appHeaderNotifBtn');

  for (const viewport of [{ width: 375, height: 667 }, { width: 667, height: 320 }]) {
    await page.setViewportSize(viewport);
    await expect(menu).toBeVisible();
    await expect(bell).toBeVisible();
    await expect.poll(() => page.locator('.app-header-actions').evaluate((header) =>
      ['#appHeaderNotifBtn', '#dashboardWorkspaceMenuButton'].map((selector) => {
        const control = header.querySelector(selector);
        const { width, height, y } = control.getBoundingClientRect();
        return { width, height, y, radius: getComputedStyle(control).borderRadius };
      }),
    )).toEqual([expect.objectContaining({ width: 40, height: 40, radius: '8px' }), expect.objectContaining({ width: 40, height: 40, radius: '8px' })]);
    const [bellBox, menuBox] = await Promise.all([bell.boundingBox(), menu.boundingBox()]);
    expect(menuBox.y).toBeCloseTo(bellBox.y, 0);
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(menu).toBeHidden();
  await expect(bell).toHaveCSS('width', '34px');
});

test('visitor and presentation tables retain their records on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/visitors') {
      return route.fulfill({ json: { success: true, visitors: [{
        id: 'visitor', fullName: 'Example Visitor', fee: 100, paymentStatus: 'paid', paymentMethod: 'upi',
        paymentReference: 'TEST-REFERENCE', checkedInAt: '2026-11-25T10:00:00Z',
      }] } });
    }
    if (url.pathname === '/api/admin/presentation/master-scoresheet') {
      return route.fulfill({ json: { masterSheet: [{
        teamId: 'team', teamName: 'Example Squad',
        juryMetrics: { evaluationsCount: 1, averageTotal: 80 },
        peerMetrics: { ballotCount: 2, averageScore: 9 },
      }] } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/visitors`);
  await expect(page.getByRole('heading', { name: 'Visitor list', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Open workspace menu' }).click();
  const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
  const active = navigation.getByRole('button', { name: 'Visitors', exact: true });
  await expect(active).toHaveAttribute('aria-current', 'page');
  await expect.poll(async () => {
    const strip = await navigation.boundingBox();
    const item = await active.boundingBox();
    return Boolean(strip && item && item.y >= strip.y - 1 && item.y + item.height <= strip.y + strip.height + 1);
  }).toBe(true);
  await page.getByRole('button', { name: 'Close workspace menu' }).click();
  const visitors = page.getByRole('region', { name: 'Visitor register' });
  await expect(visitors.getByRole('row', { name: /Example Visitor.*Paid.*UPI.*TEST-REFERENCE/ })).toBeVisible();
  expect(await visitors.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);

  await page.goto(`${origin}/dashboard/#admin/presentation`);
  await page.getByRole('tab', { name: 'Master Scoresheet' }).click();
  const scoresheet = page.getByRole('region', { name: 'Jury and peer scoresheet' });
  await expect(scoresheet.getByRole('row', { name: /Example Squad.*80 \/ 100.*9 \/ 10/ })).toBeVisible();
  expect(await scoresheet.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});

test('certificates use published judging results and issue independently of stage presentations', async ({ page }) => {
  let published = false;
  const issued = [];
  const presentationRequests = [];
  const standings = { leaderboard: [], readinessForPodiumLock: { blockers: [] } };
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/jury-workflow') return route.fulfill({ json: {
      success: true,
      rounds: [{ kind: 'floor', status: 'closed' }, { kind: 'final', status: 'closed' }],
      judges: [], prizes: [], finalistIds: [], events: [],
      floor: standings, final: standings, legacy: standings,
      podiumLock: published ? { is_published: true, prize_mappings: [] } : null,
    } });
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { certificateTemplate: null } } });
    if (url.pathname === '/api/admin/credentials/options') return published
      ? route.fulfill({ json: { success: true, teams: [], awards: [] } })
      : route.fulfill({ status: 200, json: { success: true, teams: [], awards: [], unavailableReason: 'Publish the official podium before issuing certificates.' } });
    if (url.pathname === '/api/admin/credentials/preview') return route.fulfill({ json: {
      success: true, digest: 'fixture-preview',
      recipients: [{ id: 'cert-1', name: 'Example Winner', squad: 'Example Squad', award: 'Winner',
        status: issued.length ? 'issued' : 'eligible', certificateId: issued.length ? 'cert-1' : null }],
    } });
    if (url.pathname === '/api/admin/credentials/generate') {
      issued.push(route.request().postDataJSON());
      return route.fulfill({ json: {
        success: true, issuedCount: 1,
      } });
    }
    if (url.pathname.startsWith('/api/admin/presentation') || url.pathname === '/api/admin/stages') {
      presentationRequests.push(url.pathname);
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dashboard/#admin/credentials`);
  const preview = page.getByRole('button', { name: 'Preview recipients' });
  await expect(page.getByRole('alert').filter({ hasText: 'Publish the official podium before issuing certificates.' })).toBeVisible();
  await expect(preview).toHaveCount(0);
  await page.getByRole('button', { name: 'Certificate design' }).click();
  await expect(page.getByRole('heading', { name: 'Certificate templates' })).toBeVisible();
  await page.getByRole('button', { name: 'Issue certificates', exact: true }).click();
  await page.getByRole('button', { name: 'Check results again' }).click();
  await expect(preview).toHaveCount(0);

  published = true;
  await page.getByRole('link', { name: 'Final Judging & Results' }).click();
  await expect(page).toHaveURL(/#admin\/deliberation\?tab=winners$/);
  await expect(page.getByRole('tab', { name: 'Winners & publishing', selected: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open Certificates' }).click();
  await page.getByLabel('Certificate type', { exact: true }).selectOption('winner');
  await expect(preview).toBeEnabled();
  await preview.click();
  await page.getByRole('button', { name: 'Issue all eligible (1)' }).click();
  expect(issued).toEqual([]);
  await page.getByRole('dialog', { name: 'Confirm certificate issuance' }).getByRole('button', { name: 'Confirm and issue' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Issued 1 Winner' })).toBeVisible();
  await preview.click();
  await expect(page.getByRole('link', { name: 'Verify', exact: true })).toHaveAttribute('href', '/verify?id=cert-1');
  expect(issued).toEqual([{ scope: { kind: 'winner' }, digest: 'fixture-preview' }]);
  expect(presentationRequests).toEqual([]);
});

test('coordinator incidents live with complaints and keep their own status workflow', async ({ page }) => {
  let incidentStatus = 'open';
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/coordinator-operations') return route.fulfill({ json: {
      success: true, coordinators: [], assignments: [],
      incidents: [{ id: 'incident', title: 'Power desk follow-up', severity: 'medium', status: incidentStatus }],
    } });
    if (url.pathname === '/api/admin/coordinator-incidents/incident') {
      incidentStatus = route.request().postDataJSON().status;
      return route.fulfill({ json: { success: true, incident: { id: 'incident', title: 'Power desk follow-up', severity: 'medium', status: incidentStatus } } });
    }
    return route.fulfill({ json: { success: true, complaints: [], coordinators: [], actions: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/complaints?tab=incidents`);
  await expect(page.getByRole('heading', { name: 'Incident queue' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Status for Power desk follow-up' }).selectOption('resolved');
  await expect(page.getByText('No open incidents.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Open incidents only' }).uncheck();
  await expect(page.getByRole('combobox', { name: 'Status for Power desk follow-up' })).toHaveValue('resolved');

  await page.getByRole('link', { name: 'Squad complaints' }).click();
  await expect(page).toHaveURL(/#admin\/complaints$/);
  await expect(page.getByRole('heading', { name: 'Squad Complaints & Coordinator Actions' })).toBeVisible();
  await page.getByRole('link', { name: 'Coordinator action log' }).click();
  await expect(page).toHaveURL(/#admin\/complaints\?tab=actions$/);
  await expect(page.getByRole('heading', { name: 'Coordinator Disciplinary Actions & Warnings Log' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Squad Complaints & Coordinator Actions' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Incident queue' })).toBeVisible();

  await page.getByRole('button', { name: 'Coordinator Tasks', exact: true }).click();
  await expect(page).toHaveURL(/#admin\/coordinatorOps$/);
  await expect(page.getByRole('heading', { name: 'Create an operations task' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Incidents', exact: true })).toHaveCount(0);
});

test('admin incident status remains acknowledged when the queue refresh fails', async ({ page }) => {
  const record = { id: 'incident', title: 'Operations follow-up', severity: 'medium', status: 'open' };
  let writes = 0;
  let recover = false;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/coordinator-incidents/incident') {
      writes++;
      expect(route.request().postDataJSON()).toEqual({ status: 'in_progress' });
      return route.fulfill({ json: { success: true, incident: { ...record, status: 'in_progress' } } });
    }
    if (url.pathname === '/api/admin/coordinator-operations') {
      if (writes && !recover) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, incidents: [writes ? { ...record, status: 'in_progress' } : record] } });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/complaints?tab=incidents`);
  const status = page.getByRole('combobox', { name: 'Status for Operations follow-up' });
  await status.selectOption('in_progress');
  await expect(page.getByText('Incident status saved.', { exact: true })).toBeVisible();
  await expect(page.getByText('Couldn’t refresh incidents.', { exact: false })).toBeVisible();
  await expect(status).toHaveValue('in_progress');
  await expect(status).toBeDisabled();
  recover = true;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(status).toBeEnabled();
  expect(writes).toBe(1);
});

test('admin workflows link directly to the settings that control them', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/config' && route.request().method() === 'GET') {
      return route.fulfill({ json: { success: true, config: { team_edits_enabled: true, team_edits_close_at: null } } });
    }
    return route.fulfill({ json: { success: true, config: {}, squads: [], teams: [], unpaid: [], waitlist: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/squads`);
  const actions = page.getByRole('button', { name: 'Squad actions' });
  const registrationControls = page.locator('#admin-squad-actions-menu');
  const openSettings = registrationControls.getByRole('button', { name: 'Team edit settings' });
  const dialog = page.getByRole('dialog', { name: 'Team edit settings' });
  await expect(dialog).toHaveCount(0);
  await actions.focus();
  await page.keyboard.press('Enter');
  const register = registrationControls.getByRole('button', { name: 'Register squad' });
  await expect(register).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(registrationControls).toBeHidden();
  await expect(actions).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(openSettings).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('checkbox', { name: 'Allow team edits' })).toBeChecked();
  await expect(dialog.getByLabel('Team edit deadline (IST)')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(registrationControls).toBeHidden();
  await expect(actions).toBeFocused();
  await actions.click();
  await openSettings.click();
  await dialog.getByRole('checkbox', { name: 'Allow team edits' }).uncheck();
  await expect(dialog.getByRole('button', { name: 'Save settings' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(actions).toBeFocused();
  await actions.click();
  await expect(registrationControls).toBeVisible();
  await actions.click();
  await expect(registrationControls).toBeHidden();
  await actions.click();
  await registrationControls.getByRole('link', { name: 'Registration capacity' }).click();
  await expect(page).toHaveURL(/#admin\/config\?tab=capacity$/);
  await expect(page.getByRole('tab', { name: 'Capacity & Reminders', selected: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Event Dates' }).click();
  await expect(page).toHaveURL(/#admin\/config\?tab=schedule$/);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Event Dates', selected: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Capacity & Reminders', selected: true })).toBeVisible();

  await page.getByRole('link', { name: 'Submission windows' }).click();
  await expect(page).toHaveURL(/#admin\/submissions\?tab=settings$/);
  await expect(page.getByRole('button', { name: 'Submission windows', pressed: true })).toBeVisible();

  await page.getByRole('button', { name: 'Announcements', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Could not load broadcast history.' })).toBeVisible();
  await page.getByRole('link', { name: 'Live broadcast settings' }).click();
  await expect(page.getByRole('tab', { name: /Live Broadcast/, selected: true })).toBeVisible();
});

test('admin route aliases and invalid bookmarks resolve to a valid sidebar destination', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    return route.fulfill({ json: { success: true, config: {}, teams: [], users: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin-payments`);
  await expect(page.getByRole('button', { name: 'Payment Methods', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/#admin\/payments$/);
  await page.goto(`${origin}/dashboard/#admin?view=config`);
  await expect(page.getByRole('button', { name: 'Event Settings', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/#admin\/config$/);
  await page.goto(`${origin}/dashboard/#admin/unknown`);
  await expect(page.getByRole('button', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/#admin$/);
});

test('prize display and institutional contacts are saved from their relevant admin pages', async ({ page }) => {
  const writes = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/config' || url.pathname === '/api/admin/credibility/verified_contacts') {
      writes.push([url.pathname, route.request().postDataJSON()]);
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: {
      success: true, config: { totalPrizePool: 'Announcing soon' },
      credibility: { verified_contacts: { is_published: false } }, prizes: [], requests: [], colleges: [],
    } });
  });

  await page.goto(`${origin}/dashboard/#admin/prizes`);
  const prizeText = page.getByRole('textbox', { name: 'Total prize display text' });
  await expect(prizeText).toHaveValue('Announcing soon');
  await prizeText.fill('₹2 lakh in prizes');
  await page.getByRole('button', { name: 'Save public prize text' }).click();
  await expect(page.getByText('Public prize text saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Colleges', exact: true }).click();
  await page.getByRole('tab', { name: 'Published Contacts' }).click();
  await expect(page.getByRole('heading', { name: /Verified Institutional Helpdesk/ })).toBeVisible();
  await page.getByRole('button', { name: 'Save Published Contacts' }).click();
  await expect(page.getByText(/Helpdesk contacts saved/)).toBeVisible();
  expect(writes).toEqual([
    ['/api/admin/config', { total_prize_pool: '₹2 lakh in prizes' }],
    ['/api/admin/credibility/verified_contacts', { content: expect.objectContaining({ is_published: false }) }],
  ]);
});

test('registration follow-up keeps manual reminders separate from reminder settings', async ({ page }) => {
  let sent = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.endsWith('/squad/remind')) {
      sent++;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 3, unpaid: 2, pendingSquad: 1, waitlisted: 1 },
      pendingSquads: [
        { id: 'account', fullName: 'Casey Without Squad', email: 'casey@example.test', phone: '9876543210', role: 'participant', createdAt: new Date().toISOString() },
      ],
      unpaid: [
        { id: 'squad', teamName: 'Circuit Builders', captainName: 'Casey', captainEmail: 'casey@example.test', status: 'pending_payment', remindersSentCount: sent, unsubscribed: false },
        { id: 'other', teamName: 'Other Squad', captainName: 'Taylor', captainEmail: 'taylor@example.test', status: 'pending_payment', remindersSentCount: 0, unsubscribed: true },
      ],
    } });
    return route.fulfill({ json: { success: true, config: {} } });
  });

  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  await expect(page.locator('.registration-follow-up-summary-card b').first()).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'Pending squad' })).toBeVisible();
  await expect(page.getByText('Casey Without Squad')).toBeVisible();
  await page.getByRole('button', { name: /Payment Pending/ }).click();
  await expect(page.getByRole('heading', { name: 'Payment Pending' })).toBeVisible();
  await expect(page.getByText('Circuit Builders')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send reminder to Other Squad' })).toBeDisabled();
  await page.getByRole('button', { name: 'Send reminder to Circuit Builders' }).click();
  await expect(page.getByText('Reminder sent to Circuit Builders.')).toBeVisible();
  await expect(page.getByText('1 / 4 reminders sent')).toBeVisible();
  await page.getByRole('link', { name: 'Registration capacity' }).click();
  await expect(page.getByRole('tab', { name: 'Capacity & Reminders', selected: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send reminder to Circuit Builders' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Registration follow-up' }).click();
  await expect(page.getByRole('heading', { name: 'Registration follow-up' })).toBeVisible();
  expect(sent).toBe(1);
});

test('judge assignments open from squad details and run independently of presentation controls', async ({ page }) => {
  let assignments = 0;
  const teams = [
    { id: 'squad', teamName: 'Circuit Builders', captain: { name: 'Casey' } },
    { id: 'other', teamName: 'Drone Builders', captain: { name: 'Sam' } },
  ];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams } });
    if (url.pathname === '/api/admin/judging/matrix') return route.fulfill({ json: {
      success: true, round: { kind: 'floor', min_reviews: 3 },
      matrix: teams.map(({ id, teamName }) => ({ teamId: id, teamName, domainTags: [], assignedJudges: [], completedCount: 0, isReady: false })),
    } });
    if (url.pathname === '/api/admin/judging/auto-assign') {
      assignments++;
      return route.fulfill({ json: { success: true, newAssignmentsCount: 2 } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/squads`);
  await page.getByRole('button', { name: 'View details for Circuit Builders' }).click();
  await page.getByRole('link', { name: 'View judge assignments' }).click();
  await expect(page).toHaveURL(/#admin\/deliberation\?tab=assignments&squad=squad$/);
  await expect(page.getByText('0 of 3 reviews · Pending')).toBeVisible();
  await expect(page.getByText('Drone Builders', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Auto-assign floor judges' })).toHaveCount(0);

  await page.getByRole('link', { name: 'All squads' }).click();
  await expect(page.getByText('Drone Builders', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Auto-assign floor judges' }).click();
  await expect(page.getByText('Judge slots assigned: 2.')).toBeVisible();
  expect(assignments).toBe(1);

  await page.getByRole('button', { name: 'Stage Presentations', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Live Presenter & Audience Voting/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Judge Matrix/ })).toHaveCount(0);
});

test('coordinator workstreams live in Accounts & Access without fetching the full directory', async ({ page }) => {
  const directoryRequests = [];
  const writes = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/users') directoryRequests.push(url.href);
    if (url.pathname === '/api/admin/coordinator-operations') return route.fulfill({ json: {
      success: true, assignments: [], coordinators: [{
        id: 'coordinator', fullName: 'Casey Coordinator', can_manage_operations: true, can_manage_content: false,
      }],
    } });
    if (url.pathname === '/api/admin/coordinator-capabilities/coordinator') writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true, users: [], teams: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/coordinatorOps`);
  await expect(page.getByRole('tab', { name: 'Coordinator roles' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Coordinator workstreams' }).click();
  await expect(page).toHaveURL(/#admin\/users\?tab=workstreams$/);
  await expect(page.getByRole('heading', { name: 'Accounts & Access' })).toBeVisible();
  await page.reload();
  const workstream = page.getByRole('combobox', { name: 'Workstream for Casey Coordinator' });
  await expect(workstream).toHaveValue('operations');
  await workstream.selectOption('both');
  await expect(page.getByText('Workstream updated for Casey Coordinator.')).toBeVisible();
  await expect(workstream).toHaveValue('both');
  expect(writes).toEqual([{ canManageOperations: true, canManageContent: true }]);
  expect(directoryRequests).toEqual([]);
  await page.getByRole('link', { name: 'Back to accounts' }).click();
  await expect(page.getByRole('button', { name: 'Add account' })).toBeVisible();
  expect(directoryRequests).toHaveLength(1);
});

test('project feedback is controlled from Communications with a field-only update', async ({ page }) => {
  let enabled = false;
  const writes = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { projectFeedbackEnabled: enabled } } });
    if (url.pathname === '/api/admin/config' && route.request().method() === 'GET') {
      return route.fulfill({ json: { success: true, config: { wifi_ssid: 'test-network', wifi_password: 'test-password' } } });
    }
    if (url.pathname === '/api/admin/config' && route.request().method() === 'PATCH') {
      const update = route.request().postDataJSON();
      writes.push(update);
      enabled = update.project_feedback_enabled;
      return route.fulfill({ json: { success: true, config: { projectFeedbackEnabled: enabled } } });
    }
    return route.fulfill({ json: { success: true, feedback: [], entries: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin/config`);
  await expect(page.getByRole('tab', { name: 'Registration Status & Window' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Enable public project feedback' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Project Feedback', exact: true }).click();
  await expect(page).toHaveURL(/#admin\/projectFeedback$/);
  const toggle = page.getByRole('checkbox', { name: 'Enable public project feedback' });
  const save = page.getByRole('button', { name: 'Save project feedback settings' });
  await expect(toggle).not.toBeChecked();
  await expect(save).toBeDisabled();
  await toggle.check();
  await save.click();
  await expect(page.getByText('Public project feedback is open.')).toBeVisible();
  await page.reload();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await save.click();
  await expect(page.getByText('Public project feedback is closed.')).toBeVisible();
  expect(writes).toEqual([{ project_feedback_enabled: true }, { project_feedback_enabled: false }]);
});

test('squad details open Desk Consent with the squad search prefilled', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: {
      success: true, teams: [{ id: 'squad-001', teamName: 'Circuit Builders', captain: { name: 'Casey' } }],
    } });
    if (url.pathname === '/api/consent/desk/members') return route.fulfill({ json: {
      success: true, members: [
        { id: 'adult-1', teamId: 'squad-001', name: 'Casey Builder', ageCategory: 'adult', confirmationStatus: 'pending' },
        { id: 'adult-2', teamId: 'squad-002', name: 'Other Builder', ageCategory: 'adult', confirmationStatus: 'pending' },
      ],
    } });
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/squads`);
  await page.getByRole('button', { name: 'View details for Circuit Builders' }).click();
  await page.getByRole('link', { name: 'Open squad in Desk Consent' }).click();
  await expect(page).toHaveURL(/\/desk\/consent\/?\?squad=squad-001$/);
  await expect(page.getByRole('textbox', { name: 'Search participant by name, email, or squad' })).toHaveValue('squad-001');
  await expect(page.getByText('Casey Builder', { exact: true })).toBeVisible();
  await expect(page.getByText('Other Builder', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('Other Builder', { exact: true })).toBeVisible();
});

test('Desk Consent records adult choices in a modal with inline retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/consent/desk/members') return route.fulfill({ json: {
      success: true,
      members: attempts < 2 ? [{ id: 'adult-1', name: 'Casey Builder', ageCategory: 'adult', confirmationStatus: 'pending' }] : [],
    } });
    if (url.pathname === '/api/consent/desk/adult-1') {
      attempts++;
      const { consents } = route.request().postDataJSON();
      expect(consents.event_processing).toBe(true);
      expect(consents.age_18_declaration).toBe(true);
      return attempts === 1
        ? route.fulfill({ status: 503, json: { error: 'Please try again.' } })
        : route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/desk/consent/`);
  const opener = page.getByRole('button', { name: 'Record in-person consent' });
  const dialog = page.getByRole('dialog', { name: 'Record in-person consent' });
  await opener.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Casey Builder: your privacy choices' })).toBeVisible();
  const save = dialog.getByRole('button', { name: 'Record these choices' });
  await expect(save).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  await opener.click();
  const requiredChoices = dialog.getByRole('checkbox', { name: /Required/ });
  await expect(requiredChoices).toHaveCount(2);
  await requiredChoices.nth(0).check();
  await requiredChoices.nth(1).check();
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Please try again.');
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('In-person consent recorded for Casey Builder.')).toBeVisible();
});

test('temporary auth failure preserves the session and pending conduct work', async ({ page }) => {
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me' && ++attempts === 1) return route.fulfill({ status: 503, json: {} });
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#profile`);
  await expect(page.getByRole('heading', { name: 'Couldn’t connect to your workspace' })).toBeVisible();
  expect(await page.evaluate(() => ({
    token: localStorage.getItem('vayuthon_token'),
    pending: sessionStorage.getItem('vayuthon_conduct_pending:test'),
  }))).toEqual({ token: 'test-session', pending: 'pending' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(page.getByRole('heading', { name: 'Couldn’t connect to your workspace' })).toHaveCount(0);
});

test('an expired cached session opens sign-in without loading admin records', async ({ page }) => {
  const adminRequests = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ status: 401, json: {} });
    if (url.pathname.startsWith('/api/admin/')) adminRequests.push(url.pathname);
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await expect(page).toHaveURL(/\/login\/\?redirect=/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('/dashboard/#admin/announcements');
  expect(adminRequests).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_user'))).toBeNull();
});

test('a refused renewal clears the cached session and opens sign-in', async ({ page }) => {
  let renewals = 0;
  await page.addInitScript(() => localStorage.setItem('vayuthon_session_renewable', 'true'));
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/refresh') renewals++;
    if (url.pathname === '/api/auth/me' || url.pathname === '/api/auth/refresh') {
      return route.fulfill({ status: 401, json: {} });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/?workspace=ambassador`);
  await expect(page).toHaveURL(/\/login\/\?redirect=/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('/dashboard/?workspace=ambassador');
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBeNull();
  expect(renewals).toBe(1);
});

test('a forbidden dashboard request signs out only when the session is expired', async ({ page }) => {
  let expired = false;
  let authChecks = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') {
      authChecks++;
      return expired
        ? route.fulfill({ status: 401, json: {} })
        : route.fulfill({ json: { success: true, user } });
    }
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ status: 403, json: {} });
    if (url.pathname === '/api/admin/users') return route.fulfill({ json: { success: true, users: [] } });
    return route.fulfill({ json: { success: true, announcements: [] } });
  });

  await page.goto(`${origin}/dashboard/#admin`);
  await expect(page.getByRole('alert')).toContainText('Couldn’t load admin records.');
  expect(authChecks).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBe('test-session');

  expired = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(/\/login\/\?redirect=/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('/dashboard/#admin');
  expect(await page.evaluate(() => ({
    token: localStorage.getItem('vayuthon_token'),
    user: localStorage.getItem('vayuthon_user'),
  }))).toEqual({ token: null, user: null });
});

test('admin overview retries a failed summary and keeps full lists off the initial load', async ({ page }) => {
  const requests = [];
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/admin/')) requests.push(url.pathname + url.search);
    if (url.pathname === '/api/admin/registrations') {
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: {
        success: true,
        teams: [{ id: 'squad', teamName: 'Circuit Builders', medium: 'hardware', status: 'confirmed', participantCount: 3 }],
        summary: { totalSquads: 98, totalBuilders: 302, hardwareHybridCount: 53, softwareCount: 45, confirmedCount: 91 },
      } });
    }
    if (url.pathname === '/api/admin/users') return route.fulfill({ json: { success: true, users: [], totalUsers: 400 } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin`);
  await expect(page.getByRole('alert')).toContainText('Couldn’t load admin records.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Circuit Builders', { exact: true })).toBeVisible();
  await expect(page.getByText('View All (98)', { exact: false })).toBeVisible();
  expect(requests.every((request) => request.endsWith('?view=overview'))).toBe(true);
});

test('payment desk clears the selected squad before a failed lookup', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.endsWith('/payments/VAYU26-SQ-1001')) {
      return route.fulfill({ json: { success: true, team: {
        id: 'squad-1', publicId: 'VAYU26-SQ-1001', teamName: 'First Squad',
        registrationPlan: 'team_pass',
        payment: { order_id: 'cash_first', status: 'created', provider: 'cash_on_site', amount: 499 },
      } } });
    }
    if (url.pathname.endsWith('/payments/VAYU26-SQ-1002')) return route.abort();
    if (url.pathname.endsWith('/payments/VAYU26-SQ-1003')) {
      return route.fulfill({ json: { success: true, team: {
        id: 'squad-3', teamName: 'Third Squad', registrationPlan: 'team_pass', payment: null,
      } } });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#onboarderPayments`);
  const input = page.getByRole('textbox', { name: 'Squad ID' });
  const confirm = page.getByRole('button', { name: 'Confirm collection' });
  await input.fill('VAYU26-SQ-1001');
  await input.press('Enter');
  await expect(confirm).toBeVisible();
  await input.fill('VAYU26-SQ-1002');
  await expect(confirm).toHaveCount(0);
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Could not reach the server');
  await expect(page.getByText('First Squad', { exact: true })).toHaveCount(0);
  await input.fill('VAYU26-SQ-1003');
  await input.press('Enter');
  await expect(page.getByText('Third Squad', { exact: true })).toBeVisible();
  await expect(confirm).toHaveCount(0);
});

test('admin registration modal keeps keyboard focus inside and restores the opener', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams: [], summary: {} } });
    if (url.pathname === '/api/onboarder/config') return route.fulfill({ json: {
      success: true, spotRegistration: { minTeamSize: 2, maxTeamSize: 4, plans: [], gateways: [] },
    } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/squads`);
  await expect(page.getByRole('link', { name: 'Desk Consent ↗' })).toHaveCount(0);
  const actions = page.getByRole('button', { name: 'Squad actions' });
  await actions.click();
  const opener = page.getByRole('button', { name: 'Register squad', exact: true });
  await opener.click();
  await expect(page).toHaveURL(/#admin\/squads$/);
  const dialog = page.getByRole('dialog', { name: 'Register a squad' });
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  for (const key of ['Shift+Tab', 'Tab', 'Tab']) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate((element) => {
      return element.contains(document.activeElement) || document.activeElement === document.body;
    })).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeHidden();
  await expect(actions).toBeFocused();
});

for (const { name, width, height, inline } of [
  { name: 'admin desktop', width: 1440, height: 800, inline: false },
  { name: 'admin short landscape', width: 720, height: 360, inline: false },
  { name: 'helpdesk narrow mobile', width: 320, height: 570, inline: true },
]) {
  test(`staff squad registration keeps its actions compact and reachable on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const staff = inline ? { ...user, role: 'helpdesk' } : user;
    await mockDashboard(page, (route, url) => {
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: staff } });
      if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams: [], summary: {} } });
      if (url.pathname === '/api/onboarder/config') return route.fulfill({ json: {
        success: true,
        spotRegistration: {
          minTeamSize: 2, maxTeamSize: 5, currency: 'INR', gateways: [],
          plans: [{ id: 'team_pass', name: 'Team Pass', price: 499 }],
        },
      } });
      expect(url.pathname).not.toBe('/api/onboarder/squads/register');
      return route.fulfill({ json: { success: true } });
    }, staff);
    await page.goto(`${origin}/dashboard/${inline ? '#helpdeskRegistration' : '#admin/squads'}`);
    if (inline) {
      await expect(page.getByText('Only authorized desk staff can register a squad on behalf of its captain.')).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'Squad actions' }).click();
      await page.getByRole('button', { name: 'Register squad', exact: true }).click();
    }

    const form = page.locator('.admin-direct-squad__form');
    const stepBody = form.locator('.admin-direct-squad__step-body');
    const next = form.getByRole('button', { name: 'Continue' });
    await expect(form.getByRole('option', { name: 'Team Pass · ₹499' })).toBeAttached();
    await expect(next).toBeVisible();
    const button = await next.boundingBox();
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeLessThan(65);
    expect(button.x).toBeGreaterThanOrEqual(0);
    expect(button.x + button.width).toBeLessThanOrEqual(width);
    if (!inline) {
      await expect(next).toBeInViewport({ ratio: 1 });
      if (height === 800) {
        const surface = await page.locator('.dashboard-modal__surface').boundingBox();
        expect(surface.height).toBeLessThan(570);
      }
    }
    await form.getByRole('textbox', { name: 'Squad name' }).fill('Layout Test Squad');
    await form.getByRole('textbox', { name: 'Project / problem statement' }).fill('A test-only problem statement');
    await next.click();
    await expect(form.getByRole('group', { name: 'Captain' })).toBeVisible();
    if (!inline && height === 360) {
      expect(await stepBody.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
      await stepBody.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(next).toBeInViewport({ ratio: 1 });
    }
    const builders = form.getByRole('group', { name: /Captain|Builder 2/ });
    for (const [index, builder] of (await builders.all()).entries()) {
      await builder.getByRole('combobox', { name: 'Builder type' }).selectOption('independent');
      await builder.getByRole('textbox', { name: 'Full name' }).fill(`Test Builder ${index}`);
      await builder.getByRole('textbox', { name: 'Email' }).fill(`builder${index}@example.test`);
      await builder.getByRole('textbox', { name: 'Mobile number' }).fill(`999000001${index}`);
    }
    await next.click();
    await form.getByRole('radio', { name: 'Pay in dashboard later' }).check();
    await form.getByRole('checkbox', { name: /Captain consent confirmed/ }).check();
    await next.click();
    await expect(form.getByRole('heading', { name: 'Review registration' })).toBeVisible();
    const submit = form.getByRole('button', { name: 'Register squad with pending payment' });
    await expect(submit).toBeEnabled();
    if (!inline) await expect(submit).toBeInViewport({ ratio: 1 });
  });
}

test('judges land in the current round and see voting when deliberation is open', async ({ page }) => {
  const judge = { ...user, role: 'judge' };
  let session = null;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: judge } });
    if (url.pathname === '/api/judge/teams') return route.fulfill({ json: {
      success: true, stageOpen: true, totalTeams: 0, round: { kind: 'final' }, teams: [],
    } });
    if (url.pathname === '/api/judge/deliberation/current') {
      return route.fulfill({ json: { success: true, session } });
    }
    return route.fulfill({ json: { success: true } });
  }, judge);
  await page.goto(`${origin}/dashboard/`);
  await expect(page.getByRole('heading', { name: 'Team evaluations' })).toBeVisible();
  await expect(page.locator('.judge-studio-eyebrow')).toHaveText('Final jury');
  await expect(page.getByRole('button', { name: 'Final winners vote', exact: true })).toHaveCount(0);
  session = { status: 'active' };
  await page.reload();
  await expect(page.getByRole('button', { name: 'Final winners vote', exact: true })).toBeVisible();
});

test('mentors land in help requests and can return a claimed request', async ({ page }) => {
  const mentor = { ...user, role: 'mentor' };
  const ticket = {
    id: 'request', title: 'Help with the demo', description: 'The sensor is offline.',
    urgency: 'high', domain: 'hardware', squad_name: 'Circuit Builders',
    squad_track: 'hardware', table_number: 'B-14', status: 'claimed',
    claimed_by: mentor.id, created_at: new Date().toISOString(),
  };
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: mentor } });
    if (url.pathname === '/api/mentor/tickets/request/release') {
      ticket.status = 'open';
      ticket.claimed_by = null;
      return route.fulfill({ json: { success: true, ticket } });
    }
    if (url.pathname === '/api/mentor/tickets') return route.fulfill({ json: { success: true, tickets: [ticket] } });
    if (url.pathname === '/api/mentor/teams') return route.fulfill({ json: { success: true, totalTeams: 0, teams: [] } });
    return route.fulfill({ json: { success: true } });
  }, mentor);
  await page.goto(`${origin}/dashboard/`);
  await expect(page.getByRole('heading', { name: 'Help requests', exact: true })).toBeVisible();
  await expect(page.getByText(/Claimed by you/)).toBeVisible();
  await page.getByRole('button', { name: 'Return to queue' }).click();
  await expect(page.getByRole('button', { name: 'Claim Ticket' })).toBeVisible();
  await page.getByRole('tab', { name: 'Assigned teams' }).click();
  await expect(page).toHaveURL(/#mentorTeams$/);
  await expect(page.getByRole('heading', { name: 'Assigned teams', exact: true })).toBeVisible();
});

test('plan upgrades show pending requests when the page is reopened', async ({ page }) => {
  const pendingUpgrade = { balanceDue: 200, paymentOrderId: 'cash_upgrade_existing' };
  let requested = false;
  let confirmed = false;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations/squad/upgrade-meals') {
      requested = true;
      return route.fulfill({ json: { success: true, upgrade: pendingUpgrade } });
    }
    if (url.pathname === '/api/admin/registrations/squad/upgrade-meals/cancel') {
      expect(route.request().postDataJSON()).toEqual({ paymentOrderId: pendingUpgrade.paymentOrderId });
      requested = false;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: {
      success: true,
      teams: [{
        id: 'squad', teamName: 'Circuit Builders', captainName: 'Casey', status: 'confirmed',
        plan: confirmed ? 'team_pass_meals' : 'team_pass', amountPaid: confirmed ? 1199 : 999,
        pendingUpgrade: requested && !confirmed ? pendingUpgrade : null,
      }],
    } });
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#admin/upgrades`);
  const upgrade = page.getByRole('button', { name: 'Upgrade · collect balance', exact: true });
  await upgrade.click();
  const dialog = page.getByRole('dialog', { name: 'Upgrade Requested' });
  await expect(dialog.getByText('cash_upgrade_existing', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Upgrade Requested', exact: true })).toBeVisible();
  await expect(upgrade).toHaveCount(0);
  await page.reload();
  const squad = page.getByRole('article').filter({ hasText: 'Circuit Builders' });
  await expect(dialog).toBeHidden();
  const details = squad.getByRole('button', { name: 'Upgrade Requested', exact: true });
  await details.click();
  await expect(dialog.getByText('cash_upgrade_existing', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toBeFocused();
  await details.click();
  await dialog.getByRole('button', { name: 'Cancel request', exact: true }).click();
  await dialog.getByRole('button', { name: 'Keep request' }).click();
  await expect(dialog.getByText('cash_upgrade_existing', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel request', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(upgrade).toBeVisible();
  await expect(details).toHaveCount(0);
  await upgrade.click();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  confirmed = true;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(squad).toHaveCount(0);
});

test('table editing shows the conflicting squad before permitting a shared assignment', async ({ page }) => {
  const updates = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/onboarder/config') return route.fulfill({ json: {
      success: true, spotRegistration: { minTeamSize: 2, maxTeamSize: 4, plans: [], gateways: [] },
    } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: {
      success: true,
      teams: [
        { id: 'squad', teamName: 'Circuit Builders', tableNumber: null, plan: 'team_pass', captainName: 'Casey', status: 'confirmed', amountPaid: 499, payment: { status: 'success' }, captain: { name: 'Casey' } },
        { id: 'drone', teamName: 'Drone Builders', tableNumber: 'A-12', plan: 'team_pass', captainName: 'Sam', status: 'confirmed', captain: { name: 'Sam' } },
      ],
    } });
    if (url.pathname === '/api/admin/teams/squad/table') {
      const update = route.request().postDataJSON();
      updates.push(update);
      return update.allowDuplicate
        ? route.fulfill({ json: { success: true, tableNumber: update.tableNumber } })
        : route.fulfill({ status: 409, json: { success: false, conflict: 'Drone Builders' } });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/squads`);
  await page.getByRole('button', { name: 'View details for Circuit Builders' }).click();
  await expect(page.getByText('Recorded amount paid: ₹499')).toBeVisible();
  await page.getByRole('link', { name: 'Review plan upgrade' }).click();
  await expect(page).toHaveURL(/#admin\/upgrades\?squad=squad$/);
  await expect(page.getByRole('button', { name: 'Upgrade · collect balance', exact: true })).toHaveCount(1);
  await expect(page.getByText('Circuit Builders', { exact: true })).toBeVisible();
  await expect(page.getByText('Drone Builders', { exact: true })).toHaveCount(0);
  await page.goBack();

  await page.getByRole('link', { name: 'Manage seating' }).click();
  await expect(page).toHaveURL(/#admin\/seating\?squad=squad$/);
  await expect(page.getByRole('button', { name: 'Assign table for Circuit Builders' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to all squads' }).click();
  const unassigned = page.getByRole('checkbox', { name: 'Unassigned tables only' });
  await unassigned.check();
  await expect(page.getByRole('row').filter({ hasText: 'Drone Builders' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assign table for Circuit Builders' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Manage seating for Circuit Builders' }).click();
  await page.getByRole('button', { name: 'Assign table for Circuit Builders' }).click();
  await page.getByRole('textbox', { name: 'Table number for Circuit Builders' }).fill('A-12');
  await page.getByRole('button', { name: 'Save table' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'already assigned to Drone Builders' })).toBeVisible();
  await page.getByRole('button', { name: 'Assign anyway' }).click();
  await expect(page.getByText('Circuit Builders assigned to table A-12.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit table for Circuit Builders' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to all squads' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Circuit Builders' })).toHaveCount(0);
  await unassigned.uncheck();
  const squadRow = page.getByRole('row').filter({ hasText: 'Circuit Builders' });
  await expect(squadRow.getByRole('cell', { name: 'A-12', exact: true })).toBeVisible();
  const actions = squadRow.getByRole('cell').last();
  await expect(actions.getByRole('button', { name: 'Edit table for Circuit Builders' })).toHaveCount(0);
  await expect(actions.getByRole('button', { name: 'Manage seating for Circuit Builders' })).toBeVisible();
  expect(updates).toEqual([
    { tableNumber: 'A-12', allowDuplicate: false },
    { tableNumber: 'A-12', allowDuplicate: true },
  ]);
});

test('participant switches to Ambassador and falls back when access is revoked', async ({ page }) => {
  const participant = {
    id: 'dual-role',
    email: 'dual@example.test',
    fullName: 'Dual Role',
    role: 'participant',
    profileComplete: true,
  };
  let approved = true;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') {
      return route.fulfill({ json: { success: true, user: {
        ...participant,
        roles: approved ? ['participant', 'ambassador'] : ['participant'],
      } } });
    }
    if (url.pathname === '/api/ambassadors/me') {
      return route.fulfill({ json: { success: true, dashboard: {
        referralCode: 'AMB-EXAMPLE',
        referralLink: 'https://example.test/register',
        milestones: [],
        paidCount: 0,
      } } });
    }
    return route.fulfill({ json: { success: true } });
  }, participant);

  await page.goto(`${origin}/dashboard/#squad`);
  const workspace = page.getByRole('combobox', { name: 'Workspace' });
  const referralHeading = page.getByRole('heading', { name: 'Your referral dashboard' });
  await expect(workspace).toHaveValue('participant');
  await workspace.selectOption('ambassador');
  await expect(referralHeading).toBeVisible();
  await expect(page.getByText('AMB-EXAMPLE', { exact: true })).toBeVisible();
  await page.goto(`${origin}/dashboard/`);
  await expect(referralHeading).toBeVisible();
  await workspace.selectOption('participant');
  await expect(workspace).toHaveValue('participant');
  await expect(referralHeading).toHaveCount(0);

  approved = false;
  await page.goto(`${origin}/dashboard/?workspace=ambassador`);
  await expect(page).not.toHaveURL(/workspace=/);
  await expect(workspace).toHaveCount(0);
  await expect(referralHeading).toHaveCount(0);
});

test('Volunteer can switch to granted Helpdesk and loses it after revocation', async ({ page }) => {
  const volunteer = { id: 'volunteer-helpdesk', email: 'staff@example.test', fullName: 'Event Staff', role: 'volunteer', profileComplete: true };
  let helpdeskGranted = true;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') {
      return route.fulfill({ json: {
        success: true, user: { ...volunteer, roles: helpdeskGranted ? ['volunteer', 'helpdesk'] : ['volunteer'] },
      } });
    }
    return route.fulfill({ json: { success: true, gateways: [] } });
  }, volunteer);

  await page.goto(`${origin}/dashboard/#volunteer`);
  const workspace = page.getByRole('combobox', { name: 'Workspace' });
  await expect(workspace).toHaveValue('volunteer');
  await workspace.selectOption('helpdesk');
  await expect(page.getByRole('textbox', { name: 'Search squad accounts' })).toBeVisible();
  await page.goto(`${origin}/dashboard/`);
  await expect(workspace).toHaveValue('helpdesk');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vayuthon_user')).role)).toBe('volunteer');

  helpdeskGranted = false;
  await page.goto(`${origin}/dashboard/?workspace=helpdesk`);
  await expect(page.getByRole('heading', { name: 'Arrival desk overview' })).toBeVisible();
  await expect(workspace).toHaveCount(0);
});

test('Admin grants Helpdesk from Users without loading the full user directory', async ({ page }) => {
  const admin = { ...user, role: 'admin' };
  const accessPath = '/api/admin/role-grants';
  const account = { id: 'staff', email: 'staff@example.test', fullName: 'Staff Account', primaryRole: 'volunteer', grants: [] };
  const directoryRequests = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: admin } });
    if (url.pathname === '/api/admin/users') directoryRequests.push(url.href);
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams: [], summary: {} } });
    if (url.pathname === accessPath && route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({ profileId: account.id, role: 'helpdesk', granted: true });
      account.grants = ['helpdesk'];
    }
    return route.fulfill({ json: { success: true, account } });
  }, admin);

  await page.goto(`${origin}/dashboard/#admin`);
  await page.getByRole('button', { name: 'Accounts & Access', exact: true }).click();
  await page.getByRole('textbox', { name: 'Account email' }).fill(account.email);
  await page.getByRole('button', { name: 'Find account' }).click();
  await page.getByRole('button', { name: 'More actions for Staff Account' }).click();
  await page.getByRole('menuitem', { name: 'Manage additional roles' }).click();
  const dialog = page.getByRole('dialog', { name: 'Additional role access' });
  await dialog.getByRole('button', { name: 'Grant Helpdesk' }).click();
  await expect(dialog.getByRole('button', { name: 'Revoke Helpdesk' })).toBeVisible();
  expect(directoryRequests).toEqual([]);
});

test('Super Admin grants staff access directly from the selected user’s Actions menu', async ({ page }) => {
  const account = { id: 'staff', email: 'staff@example.test', fullName: 'Staff Account', primaryRole: 'volunteer', grants: [] };
  let failRefresh = false;
  let writes = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/users') {
      return route.fulfill({ json: { success: true, users: [{ ...account, role: account.primaryRole }] } });
    }
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams: [] } });
    if (url.pathname === '/api/admin/role-grants') {
      if (route.request().method() === 'PATCH') {
        expect(route.request().postDataJSON()).toEqual({ profileId: account.id, role: 'helpdesk', granted: true });
        writes++;
        account.grants = ['helpdesk'];
        failRefresh = true;
      } else {
        expect(url.searchParams.get('email')).toBe(account.email);
        if (failRefresh) return route.fulfill({ status: 503, json: { error: 'Temporary role lookup outage.' } });
      }
    }
    return route.fulfill({ json: { success: true, account } });
  });

  await page.goto(`${origin}/dashboard/#admin/users`);
  await expect(page.getByRole('textbox', { name: 'Account email' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add account' }).click();
  const create = page.getByRole('dialog', { name: 'Create an account' });
  await expect(create.getByRole('textbox', { name: 'Full name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(create).toHaveCount(0);
  await page.getByRole('button', { name: 'More actions for Staff Account' }).click();
  await page.getByRole('menuitem', { name: 'Manage additional roles' }).click();
  const dialog = page.getByRole('dialog', { name: 'Additional role access' });
  await dialog.getByRole('button', { name: 'Grant Helpdesk' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Helpdesk access granted.' })).toBeVisible();
  await expect(dialog.getByRole('alert').filter({ hasText: 'The access change was saved' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Grant Helpdesk' })).toHaveCount(0);
  failRefresh = false;
  await dialog.getByRole('button', { name: 'Retry loading roles' }).click();
  await expect(dialog.getByRole('button', { name: 'Revoke Helpdesk' })).toBeVisible();
  expect(writes).toBe(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More actions for Staff Account' })).toBeFocused();
});

test('email delivery opens from Communications and saves its own provider setting', async ({ page }) => {
  let provider = null;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/config/email-provider') {
      if (route.request().method() === 'PATCH') {
        expect(route.request().postDataJSON()).toEqual({ provider: 'zoho-cpaas' });
        provider = 'zoho-cpaas';
        return route.fulfill({ json: { provider } });
      }
      return route.fulfill({ json: { provider, defaultProvider: 'zoho', available: ['zoho', 'zoho-cpaas'] } });
    }
    return route.fulfill({ json: { success: true, config: {} } });
  });

  await page.goto(`${origin}/dashboard/#admin/config`);
  await expect(page.getByRole('tab', { name: 'Registration Status & Window' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Delivery provider' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Email Delivery', exact: true }).click();
  await expect(page).toHaveURL(/#admin\/emailDelivery$/);
  await page.getByRole('combobox', { name: 'Delivery provider' }).selectOption('zoho-cpaas');
  await page.getByRole('button', { name: 'Save email provider' }).click();
  await expect(page.getByText('Current: Zoho CPaaS API')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Delivery provider' })).toHaveValue('zoho-cpaas');
});

test('announcement refresh reloads both histories while keeping the draft', async ({ page }) => {
  const reads = { event: 0, targeted: 0 };
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/broadcasts') {
      reads.targeted++;
      return route.fulfill({ json: { broadcasts: [], roles: ['captain'] } });
    }
    if (url.pathname === '/api/admin/announcements') {
      reads.event++;
      return route.fulfill({ json: { announcements: [] } });
    }
    return route.fulfill({ json: { success: true, config: {} } });
  });

  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await page.getByLabel('Title', { exact: true }).fill('Draft notice');
  await expect.poll(() => Math.min(reads.event, reads.targeted)).toBeGreaterThan(0);
  const initialReads = { ...reads };
  await page.getByRole('button', { name: /Refresh/ }).click();
  await expect.poll(() => reads.event).toBeGreaterThan(initialReads.event);
  await expect.poll(() => reads.targeted).toBeGreaterThan(initialReads.targeted);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Draft notice');
});

test('event alerts open a dialog and dashboard banners render with their severity and action', async ({ page }) => {
  const notices = [
    { id: 'banner', type: 'dashboard_banner', title: 'Event announcement', message: 'Lunch is ready.', severity: 'success', action_url: '/schedule/', action_text: 'View schedule' },
    { id: 'alert', type: 'modal_alert', title: 'Event alert', message: 'Use the east entrance.', severity: 'warning', action_url: '/venue/', action_text: 'View entrance' },
  ];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/content/dashboard-announcements') return route.fulfill({ json: { announcements: notices } });
    if (url.pathname === '/api/admin/broadcasts') return route.fulfill({ json: { broadcasts: [], roles: ['captain'] } });
    if (url.pathname === '/api/broadcasts') return route.fulfill({ json: { announcements: [] } });
    return route.fulfill({ json: { success: true, config: {} } });
  });

  await page.goto(`${origin}/dashboard/#admin/announcements`);
  const alert = page.getByRole('dialog', { name: 'Event alert' });
  await expect(alert).toBeVisible();
  await expect(alert.getByText('warning', { exact: true })).toHaveAttribute('data-severity', 'warning');
  await expect(alert.getByRole('link', { name: 'View entrance' })).toHaveAttribute('href', '/venue/');
  await page.keyboard.press('Escape');
  await expect(alert).toBeHidden();

  const banner = page.getByRole('region', { name: 'Event announcement' });
  await expect(banner).toHaveAttribute('data-severity', 'success');
  await expect(banner.getByRole('link', { name: 'View schedule' })).toHaveAttribute('href', '/schedule/');
  await banner.getByRole('button', { name: 'Dismiss banner' }).click();
  await expect(banner).toBeHidden();
  await page.locator('#appHeaderNotifBtn').click();
  await expect(page.locator('#appHeaderNotifList').getByRole('link', { name: 'View entrance' })).toHaveAttribute('href', '/venue/');
});

test('a renewable dashboard session recovers an expired read and signs out through the API', async ({ page }) => {
  let signedOut = false;
  let sessionChecked = false;
  let completedRead = false;
  await page.addInitScript(() => localStorage.setItem('vayuthon_session_renewable', 'true'));
  await mockDashboard(page, (route, url) => {
    const bearer = route.request().headers().authorization;
    if (url.pathname === '/api/auth/me') {
      if (!sessionChecked || bearer === 'Bearer cookie:00000000-0000-4000-8000-000000000011') {
        sessionChecked = true;
        return route.fulfill({ json: { success: true, user } });
      }
      return route.fulfill({ status: 401, json: {} });
    }
    if (url.pathname === '/api/auth/refresh') {
      expect(route.request().method()).toBe('POST');
      return route.fulfill({ json: { userId: user.id, session: { handle: 'cookie:00000000-0000-4000-8000-000000000011' } } });
    }
    if (url.pathname === '/api/auth/logout') {
      expect(bearer).toBe('Bearer cookie:00000000-0000-4000-8000-000000000011');
      signedOut = true;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname === '/api/admin/broadcasts') {
      if (bearer !== 'Bearer cookie:00000000-0000-4000-8000-000000000011') return route.fulfill({ status: 403, json: {} });
      completedRead = true;
      return route.fulfill({ json: { broadcasts: [], roles: ['captain'] } });
    }
    if (url.pathname === '/api/admin/announcements') return route.fulfill({ json: { announcements: [] } });
    return route.fulfill({ json: { success: true, announcements: [] } });
  });
  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await expect(page.getByRole('heading', { name: 'Compose announcement' })).toBeVisible();
  await expect.poll(() => completedRead).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBe('cookie:00000000-0000-4000-8000-000000000011');
  await page.locator('#appHeaderLogoutBtn').click();
  await expect(page).toHaveURL(/\/login\//);
  expect(signedOut).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBeNull();
});

test('sign-out clears browser state and reports a failed server revocation', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/auth/logout') return route.fulfill({ status: 503, json: { success: false } });
    if (url.pathname === '/api/admin/broadcasts') return route.fulfill({ json: { broadcasts: [], roles: [] } });
    return route.fulfill({ json: { success: true, announcements: [] } });
  });
  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await expect(page.getByRole('heading', { name: 'Compose announcement' })).toBeVisible();
  await page.locator('#appHeaderLogoutBtn').click();
  await expect(page).toHaveURL(/\/login\/\?signout=incomplete$/);
  await expect(page.getByText('Signed out on this device, but the server couldn’t confirm revocation.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBeNull();
});

test('sign-in waits for another tab’s renewal and stores the newly signed-in account', async ({ page, context }) => {
  const refreshStarted = Promise.withResolvers();
  const releaseRefresh = Promise.withResolvers();
  await context.route('**/api/auth/refresh', async route => {
    refreshStarted.resolve();
    await releaseRefresh.promise;
    await route.fulfill({ json: { userId: 'old-account', session: { handle: 'cookie:00000000-0000-4000-8000-000000000012' } } });
  });
  await context.route('**/api/auth/login', route => route.fulfill({
    json: { success: true, user: { id: 'new-account' }, session: { handle: 'cookie:00000000-0000-4000-8000-000000000013', renewable: true } },
  }));
  await context.route('**/api/auth/me', route => route.fulfill({ json: { success: true } }));
  const other = await context.newPage();
  await Promise.all([page.goto(`${origin}/login/`), other.goto(`${origin}/login/`)]);
  await page.evaluate(() => {
    localStorage.setItem('vayuthon_user', JSON.stringify({ id: 'old-account' }));
    localStorage.setItem('vayuthon_session_renewable', 'true');
    localStorage.setItem('vayuthon_token', 'old-token');
  });

  const renewal = page.evaluate(async () => {
    const { renewBrowserSession } = await import('/src/utils/browser-session.ts');
    return renewBrowserSession(location.origin, 'old-token');
  });
  try {
    await refreshStarted.promise;
    const login = other.evaluate(async () => {
      const { requestBrowserSignIn } = await import('/src/utils/browser-session.ts');
      const { data } = await requestBrowserSignIn(location.origin, '/api/auth/login', {});
      return data.user.id;
    });
    await expect.poll(() => other.evaluate(async () =>
      (await navigator.locks.query()).pending.some(lock => lock.name === 'vayuthon-session-renewal'),
    )).toBe(true);
    releaseRefresh.resolve();
    expect(await renewal).toBe('cookie:00000000-0000-4000-8000-000000000012');
    expect(await login).toBe('new-account');
    expect(await other.evaluate(() => ({
      token: localStorage.getItem('vayuthon_token'),
      user: JSON.parse(localStorage.getItem('vayuthon_user')).id,
    }))).toEqual({ token: 'cookie:00000000-0000-4000-8000-000000000013', user: 'new-account' });
  } finally {
    releaseRefresh.resolve();
  }
});

test('cookie browser sign-in stores a reference and sends its HttpOnly cookie to the API', async ({ page, context }) => {
  const reference = 'cookie:00000000-0000-4000-8000-000000000031';
  const simulatedProviderToken = 'provider-secret-in-cookie';
  let protectedRequests = 0;
  await page.addInitScript(api => { window.PUBLIC_API_URL = api; }, origin);
  await context.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/login') {
      expect(await route.request().headerValue('x-vayuthon-session')).toBe('cookie');
      return route.fulfill({
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': `vayuthon_browser_access=${encodeURIComponent(reference + '.' + simulatedProviderToken)}; HttpOnly; Path=/api; SameSite=Strict`,
        },
        json: { success: true, user, session: { handle: reference, renewable: true } },
      });
    }
    if (path === '/api/auth/me') {
      expect(await route.request().headerValue('authorization')).toBe(`Bearer ${reference}`);
      expect(await route.request().headerValue('x-requested-with')).toBe('XMLHttpRequest');
      expect(decodeURIComponent(await route.request().headerValue('cookie') || '')).toContain(simulatedProviderToken);
      protectedRequests++;
      return route.fulfill({ json: { success: true, user } });
    }
    if (path === '/api/admin/broadcasts') return route.fulfill({ json: { broadcasts: [], roles: [] } });
    return route.fulfill({ json: { success: true, announcements: [] } });
  });
  await page.goto(`${origin}/login/?redirect=%2Fdashboard%2F%23admin%2Fannouncements`);
  await page.getByLabel(/^email address$/i).fill('demo@example.test');
  await page.getByLabel(/^password$/i).fill('demo-password');
  await page.getByRole('button', { name: /Sign In to/i }).click();
  await expect(page.getByRole('heading', { name: 'Compose announcement' })).toBeVisible();
  expect(protectedRequests).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBe(reference);
  expect(await page.evaluate(() => JSON.stringify(localStorage) + document.cookie)).not.toContain(simulatedProviderToken);
  const cookie = (await context.cookies()).find(item => item.name === 'vayuthon_browser_access');
  expect(cookie?.httpOnly).toBe(true);
});

test('an eligible legacy browser session upgrades before requesting dashboard records', async ({ page }) => {
  const legacy = 'legacy.header.signature';
  const handle = 'cookie:00000000-0000-4000-8000-000000000041';
  await page.addInitScript(access => {
    sessionStorage.setItem('test-session-seeded', 'true');
    localStorage.setItem('vayuthon_token', access);
    localStorage.setItem('vayuthon_session_renewable', 'true');
    localStorage.setItem('vayuthon_user', JSON.stringify({ id: 'ops', role: 'super_admin' }));
  }, legacy);
  let upgraded = false;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/auth/refresh') {
      expect(route.request().headers().authorization).toBe(`Bearer ${legacy}`);
      upgraded = true;
      return route.fulfill({ json: { userId: user.id, session: { handle } } });
    }
    if (url.pathname === '/api/admin/broadcasts') {
      expect(route.request().headers().authorization).toBe(`Bearer ${handle}`);
      return route.fulfill({ json: { broadcasts: [], roles: [] } });
    }
    return route.fulfill({ json: { success: true, announcements: [] } });
  });
  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await expect(page.getByRole('heading', { name: 'Compose announcement' })).toBeVisible();
  expect(upgraded).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('vayuthon_token'))).toBe(handle);
});

const crmLead = { id: 'pending-squad', account_id: 'pending-squad', account_type: 'squad', captain_name: 'Pending Captain', team_name: 'Test Squad', status: 'pending_payment' };
const noCrmLeads = 'No pending registration leads were found.';
function crmResponse(leads) {
  return { success: true, page: 1, total: leads.length, totalPages: 1, leads };
}

test('CRM auto-refresh removes the empty message when a lead arrives', async ({ page }) => {
  let leads = [];
  await page.clock.install();
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/helpdesk/leads') return route.fulfill({ json: crmResponse(leads) });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  await expect(page.getByText(noCrmLeads, { exact: true })).toBeVisible();

  leads = [crmLead];
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('row', { name: /Pending Captain/ })).toBeVisible();
  await expect(page.getByText(noCrmLeads, { exact: true })).toHaveCount(0);
});

test('CRM keeps the draft when an in-flight refresh returns during editing', async ({ page }) => {
  let reads = 0;
  let startRefresh;
  let releaseRefresh;
  const refreshStarted = new Promise(resolve => { startRefresh = resolve; });
  const refreshReleased = new Promise(resolve => { releaseRefresh = resolve; });
  await page.clock.install();
  await mockDashboard(page, async (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/helpdesk/leads') {
      reads++;
      if (reads === 1) return route.fulfill({ json: crmResponse([crmLead]) });
      if (reads === 2) {
        startRefresh();
        await refreshReleased;
      }
      return route.fulfill({ json: crmResponse([]) });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  const row = page.getByRole('row', { name: /Pending Captain/ });
  await expect(row).toBeVisible();
  await page.clock.fastForward(31_000);
  await refreshStarted;

  const editor = page.getByRole('dialog', { name: 'Lead account details' });
  const note = editor.getByRole('textbox', { name: 'Internal note' });
  try {
    await row.click();
    await note.fill('Call back tomorrow');
    const refreshed = page.waitForResponse(response => new URL(response.url()).pathname === '/api/helpdesk/leads');
    releaseRefresh();
    await (await refreshed).finished();
    await page.clock.runFor(31_000);
    await expect(editor).toBeVisible();
    await expect(note).toHaveValue('Call back tomorrow');
    expect(reads).toBe(2);
  } finally {
    releaseRefresh();
  }

  await editor.getByRole('button', { name: 'Close lead details' }).click();
  await expect(editor).toHaveCount(0);
  await page.clock.fastForward(31_000);
  await expect(page.getByText(noCrmLeads, { exact: true })).toBeVisible();
  expect(reads).toBe(3);
});

test('CRM auto-refresh clears a load error when the list recovers', async ({ page }) => {
  let failing = true;
  await page.clock.install();
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/helpdesk/leads') return failing
      ? route.fulfill({ status: 503, json: { success: false, error: 'Lead list is temporarily unavailable.' } })
      : route.fulfill({ json: crmResponse([crmLead]) });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  const notice = page.getByText('Lead list is temporarily unavailable.', { exact: true });
  await expect(notice).toBeVisible();
  failing = false;
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('row', { name: /Pending Captain/ })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('CRM allows clearing an active filter even after deleting the search text', async ({ page }) => {
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/helpdesk/leads') return route.fulfill({
      json: crmResponse(url.searchParams.has('q') ? [] : [crmLead]),
    });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  const row = page.getByRole('row', { name: /Pending Captain/ });
  await expect(row).toBeVisible();
  const search = page.getByRole('textbox', { name: 'Search leads' });
  await search.fill('No matches');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No accounts matched your search.', { exact: true })).toBeVisible();
  await search.fill('');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(row).toBeVisible();
});

test('changing a team code while preview is loading hides the old team', async ({ page }) => {
  const account = { id: 'new-participant', email: 'new@example.test', fullName: 'New Participant', role: 'participant', profileComplete: true };
  const firstCode = 'A1234567890ABCDE';
  const secondCode = 'B1234567890ABCDE';
  let releaseFirst;
  const firstResponse = new Promise(resolve => { releaseFirst = resolve; });
  const previews = [];
  await mockDashboard(page, async (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: account } });
    if (url.pathname === '/api/squad/overview') return route.fulfill({ json: { success: true, team: null } });
    if (url.pathname === '/api/team-join') {
      const input = route.request().postDataJSON();
      if (input.action === 'preview') {
        previews.push(input.code);
        if (input.code === firstCode) await firstResponse;
        return route.fulfill({ json: { success: true, teamName: input.code === firstCode ? 'First Team' : 'Second Team', captainName: 'Captain' } });
      }
      return route.fulfill({ json: { success: true, request: null } });
    }
    return route.fulfill({ json: { success: true } });
  }, account);
  await page.goto(`${origin}/dashboard/?action=join#squad`);
  const code = page.getByRole('textbox', { name: 'Team code' });
  const previewButton = page.getByRole('button', { name: 'Preview team' });
  const requestButton = page.getByRole('button', { name: 'Request to join' });
  await code.fill(firstCode);
  await previewButton.click();
  await expect.poll(() => previews.length).toBe(1);
  await code.fill(secondCode);
  releaseFirst();
  await expect(previewButton).toBeEnabled();
  await expect(page.getByText('First Team', { exact: true })).toHaveCount(0);
  await expect(requestButton).toHaveCount(0);

  await previewButton.click();
  await expect(page.getByText('Second Team', { exact: true })).toBeVisible();
  await expect(requestButton).toBeVisible();
  expect(previews).toEqual([firstCode, secondCode]);
});

test('award coverage and calculation outages are not shown as verified success', async ({ page }) => {
  let coverageRequests = 0;
  let calculationRequests = 0;
  await mockDashboard(page, (route, url) => {
    const ok = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return ok({ user });
    if (url.pathname === '/api/admin/awards/coverage') {
      if (++coverageRequests === 1) return route.fulfill({ status: 503, json: { success: false } });
      return ok({ coverage: { total_colleges: 0, covered_colleges: [], uncovered_colleges: [] } });
    }
    if (url.pathname === '/api/admin/awards/calculate-auto') {
      if (++calculationRequests === 1) return route.fulfill({ status: 503, json: { success: false, error: 'Unable to verify all award participants.' } });
      return ok({ results: [{}] });
    }
    return ok({ categories: [], awards: [], colleges: [], rankings: [] });
  });

  await page.goto(`${origin}/dashboard/#admin/leaderboard`);
  await page.getByRole('tab', { name: 'Awards & Coverage' }).click();
  await expect(page.getByText('Awards coverage could not be verified')).toBeVisible();
  await expect(page.getByText(/100% Coverage/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry coverage' }).click();
  await expect(page.getByText('No approved colleges to review.')).toBeVisible();
  await expect(page.getByText(/100% Coverage/)).toHaveCount(0);
  const compute = page.getByRole('button', { name: /Compute Auto Awards/ });
  await compute.click();
  await expect(page.getByText('Unable to verify all award participants.', { exact: true })).toBeVisible();
  await compute.click();
  await expect(page.getByText(/Auto awards calculated!/)).toBeVisible();
  await expect(page.getByText('Unable to verify all award participants.', { exact: true })).toHaveCount(0);
});

test('squad ID shows invite-code guidance without sending a team preview', async ({ page }) => {
  const account = { id: 'new-participant', email: 'new@example.test', fullName: 'New Participant', role: 'participant', profileComplete: true };
  const previews = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: account } });
    if (url.pathname === '/api/squad/overview') return route.fulfill({ json: { success: true, team: null } });
    if (url.pathname === '/api/team-join') {
      const input = route.request().postDataJSON();
      if (input.action === 'preview') {
        previews.push(input.code);
        return route.fulfill({ json: { success: true, teamName: 'Fixture Squad', captainName: 'Fixture Captain' } });
      }
      return route.fulfill({ json: { success: true, request: null } });
    }
    return route.fulfill({ json: { success: true } });
  }, account);
  await page.goto(`${origin}/dashboard/?action=join#squad`);
  const code = page.getByRole('textbox', { name: 'Team code', exact: true });
  const preview = page.getByRole('button', { name: 'Preview team' });
  await code.fill('VAYU26-SQ-0042');
  await preview.click();
  await expect(page.getByRole('alert').filter({ hasText: 'That is a Squad ID, not an invite code.' })).toBeVisible();
  expect(previews).toEqual([]);

  await code.fill(' a1234567890abcde ');
  await preview.click();
  await expect(page.getByText('Fixture Squad', { exact: true })).toBeVisible();
  expect(previews).toEqual(['A1234567890ABCDE']);
});

test('admin navigation reuses fresh squad data and manual refresh bypasses it', async ({ page }) => {
  await page.clock.install();
  const requests = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations' || url.pathname === '/api/admin/users') {
      requests.push(url.pathname + url.search);
      return route.fulfill({ json: {
        success: true,
        teams: [{ id: 'fixture-squad', teamName: 'Cached Circuit Builders', status: 'confirmed', participantCount: 3 }],
        summary: { totalSquads: 1, totalBuilders: 3, hardwareHybridCount: 1, softwareCount: 0, confirmedCount: 1 },
        users: [], totalUsers: 0,
      } });
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin`);
  const registrationCount = view => requests.filter(path => path === '/api/admin/registrations' + view).length;
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  const open = label => nav.getByRole('button', { name: label, exact: true }).click();
  const squad = page.getByRole('row').filter({ hasText: 'Cached Circuit Builders' });
  await expect(page.getByText('Cached Circuit Builders', { exact: true })).toBeVisible();
  await open('Squads');
  await expect(squad).toBeVisible();
  expect(registrationCount('')).toBe(1);
  await open('Overview');
  await expect(page.getByText('Cached Circuit Builders', { exact: true })).toBeVisible();
  expect(registrationCount('?view=overview')).toBe(1);
  await open('Squads');
  await expect(squad).toBeVisible();
  expect(registrationCount('')).toBe(1);

  await page.getByRole('button', { name: 'Squad actions', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => registrationCount('')).toBe(2);
  await expect(squad).toBeVisible();

  await open('Overview');
  await expect.poll(() => registrationCount('?view=overview')).toBe(2);
  await page.clock.fastForward(31_000);
  await open('Squads');
  await expect.poll(() => registrationCount('')).toBe(3);
});
