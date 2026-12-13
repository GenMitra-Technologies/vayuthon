import { test, expect } from '@playwright/test';
import { projectReportPilots } from '../src/components/dashboard/sidebar/project-report-pilots.mjs';

const origin = process.env.SUBMISSION_TEST_URL || 'http://127.0.0.1:4321';

for (const pilot of projectReportPilots) {
  test(`squad pilot: ${pilot.title}`, async ({ page }, testInfo) => {
    const user = { id: 'captain', email: 'captain@example.test', fullName: 'Squad Captain', role: 'captain', profileComplete: true };
    const team = { id: 'team', teamName: 'Test Squad', status: 'confirmed', participants: [], captain: { isMe: true } };
    let published = false;
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      localStorage.setItem('vayuthon_token', 'report-session');
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
      if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { status: 'RESULTS_PUBLISHED' } } });
      if (url.pathname === '/api/squad/overview') return route.fulfill({ json: { success: true, team } });
      if (url.pathname === '/api/squad/project-report') {
        expect(route.request().headers().authorization).toBe('Bearer report-session');
        const report = published ? {
          project: {
            title: pilot.title, teamName: team.teamName, summary: pilot.summary,
            artifacts: { Repository: 'https://example.test/source', 'Unsafe demo link': 'javascript:alert(1)' },
            floorMinReviews: pilot.floorMinReviews,
            rounds: pilot.rounds,
          },
          notes: pilot.notes,
          publishedAt: '2026-11-28T20:00:00Z',
        } : null;
        return route.fulfill({ json: { report } });
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/dashboard/#squad`);
    const menu = page.getByRole('button', { name: 'Open workspace menu' });
    await menu.click();
    const report = page.locator('#project-report');
    const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
    await expect(navigation.getByRole('button', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
    const sidebarGroups = await navigation.locator('.dash-nav-group-label').allTextContents();
    expect(sidebarGroups).toEqual(['Team', 'Project', 'Event access', 'Support', 'Account']);
    await expect(report).toHaveCount(0);
    await navigation.getByRole('button', { name: 'Project Report', exact: true }).click();
    await expect(page).toHaveURL(/#project-report$/);
    await expect(page.getByText('No published project report is available for your squad yet.')).toBeVisible();
    published = true;
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/squad/project-report')),
      page.reload(),
    ]);
    if (pilot.rounds.length) {
      const floor = pilot.rounds.find(round => round.kind === 'floor');
      const scores = report.getByRole('table', { name: 'Average scores by evaluation round' });
      await expect(scores.getByRole('columnheader', { name: 'Initial evaluation' })).toBeVisible();
      await expect(scores.getByRole('row', { name: /Average score/ })).toContainText(`${floor.total}/100`);
      await expect(scores.getByRole('rowheader', { name: 'Innovation', exact: true })).toHaveCount(1);
      expect(await report.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
        await report.evaluate(element => element.clientWidth),
      );
      await expect(report.getByRole('heading', { name: /Final evaluation/ })).toHaveCount(pilot.rounds.filter(round => round.kind === 'final').length);
    } else {
      await expect(report).toContainText('Jury evaluation unavailable.');
    }
    await expect(report).not.toContainText('required initial reviews submitted');
    await expect(report.getByRole('rowheader', { name: 'Submitted scorecards' })).toHaveCount(0);
    if (pilot.title === 'Field monitor') {
      await expect(report.getByRole('heading', { name: 'Earlier evaluation' })).toBeVisible();
    }
    await expect(report).toContainText(pilot.notes.nextSteps);
    await expect(report).toContainText('Published 29 Nov 2026');
    await expect(report.getByRole('link', { name: 'Repository' })).toHaveAttribute('href', 'https://example.test/source');
    await expect(report.getByRole('heading', { name: 'Project feedback', exact: true })).toBeVisible();
    await expect(report.locator('.project-report-evaluation')).toHaveCSS('padding-top', '12px');
    await expect(report.locator('.project-report-evidence')).toHaveCSS('padding-bottom', '0px');
    await expect(report.getByRole('link', { name: 'Unsafe demo link' })).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(report).toBeHidden();
    const printable = page.locator('.project-report-print');
    await expect(printable).toBeVisible();
    await expect(printable.getByRole('heading', { name: 'Vayuthon Project Report', level: 1 })).toBeVisible();
    for (const logo of ['Vayuthon', 'GenMitra Innovations LLP']) {
      const image = printable.getByRole('img', { name: logo, exact: true });
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(element => element.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(printable.getByRole('link', { name: 'Repository' })).toHaveAttribute('href', 'https://example.test/source');
    await expect(printable).toContainText(pilot.title);
    await expect(printable).toContainText(pilot.notes.nextSteps);
    await expect(printable).not.toContainText('required initial reviews submitted');
    await expect(printable.getByRole('rowheader', { name: 'Submitted scorecards' })).toHaveCount(0);
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
    await testInfo.attach(pilot.title, { body: pdf, contentType: 'application/pdf' });
    await page.emulateMedia({ media: 'screen' });
    await menu.click();
    await navigation.getByRole('button', { name: 'Overview', exact: true }).click();
    await expect(page).toHaveURL(/#squad$/);
    await expect(report).toHaveCount(0);
  });
}

for (const legacy of [false, true]) {
  test(`organizer reviews and publishes a ${legacy ? 'legacy' : 'judge-authored'} report batch`, async ({ page }) => {
    const user = { id: 'admin', email: 'admin@example.test', fullName: 'Organizer', role: 'admin', profileComplete: true };
    const squad = { id: 'team', name: legacy ? 'Long Fixture Squad Name for the Compact Phone Display' : 'Test Squad', title: 'Field monitor', status: 'missing', revision: null, notifiedAt: null, notificationStatus: 'missing' };
    let submitted = false;
    let canPublish = false;
    const notes = { strengths: 'Clear prototype', improvements: 'Calibrate the sensor', nextSteps: 'Compare readings against a reference sensor' };
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      localStorage.setItem('vayuthon_token', 'organizer-session');
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
      if (url.pathname === '/api/admin/project-reports') {
        const list = () => route.fulfill({ json: { canPublish, squads: [squad] } });
        if (route.request().method() === 'GET') return list();
        const request = route.request().postDataJSON();
        switch (request.action) {
          case 'generate':
            Object.assign(squad, { status: 'draft', revision: 0 });
            return list();
          case 'detail':
            return route.fulfill({ json: {
              report: { status: squad.status, revision: squad.revision, notes, ...(!legacy && { feedback_judge_id: 'judge', judge_feedback_submitted: submitted }) },
              project: { teamName: squad.name, title: squad.title, summary: 'Measures water levels.', artifacts: { Repository: 'https://example.test/source', 'Walkthrough video': 'incomplete-url' }, rounds: [], floorMinReviews: 2 },
              comments: [],
            } });
          case 'save':
            expect(request.revision).toBe(0);
            expect(request.notes.nextSteps).toBe('Compare 20 readings against a reference sensor');
            notes.nextSteps = request.notes.nextSteps;
            squad.revision = 1;
            return route.fulfill({ json: {} });
          case 'approve':
            expect(request.revision).toBe(1);
            if (legacy) expect(request.notes).toEqual(notes);
            else expect(request.notes).toBeUndefined();
            Object.assign(squad, { status: 'approved', revision: 2 });
            return route.fulfill({ json: {} });
          case 'publish_batch':
            expect(request.batch).toEqual([{ teamId: squad.id, revision: 2 }]);
            Object.assign(squad, { status: 'published', revision: 3, notificationStatus: 'queued' });
            return route.fulfill({ json: { publishedCount: 1, failures: [] } });
        }
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.setViewportSize({ width: legacy ? 320 : 390, height: legacy ? 300 : 844 });
    await page.goto(`${origin}/dashboard/#admin/submissions?tab=reports`);
    await expect(page.getByRole('heading', { name: 'Project reports' })).toBeVisible();
    const search = page.getByRole('searchbox', { name: 'Search reports' });
    await search.fill('unknown project');
    await expect(page.getByText('No reports match your search and filter.')).toBeVisible();
    await search.fill('field monitor');
    await page.getByRole('button', { name: 'Generate drafts' }).click();
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: `${squad.name} report` });
    await expect(dialog.getByRole('heading', { name: `${squad.name} report` })).toBeFocused();
    await dialog.getByRole('button', { name: 'Project evidence' }).click();
    await expect(dialog.getByText('Jury evaluation unavailable.')).toBeVisible();
    await expect(dialog.getByText('0 of 2 required initial reviews submitted')).toBeVisible();
    const artifacts = dialog.getByRole('region', { name: 'Submitted artifacts' });
    await expect(artifacts.getByRole('link', { name: /Repository/ })).toHaveAttribute('href', 'https://example.test/source');
    await expect(artifacts.getByText('Link unavailable')).toBeVisible();
    await expect(artifacts.getByRole('link', { name: /Walkthrough video/ })).toHaveCount(0);
    await expect(dialog.getByText('No submitted judge comments are available.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Feedback', exact: true }).click();
    const panel = page.locator('.admin-project-reports');
    expect(await panel.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
      await panel.evaluate(element => element.clientWidth),
    );
    if (!legacy) {
      await expect(dialog.getByText('Waiting for the assigned judge to submit feedback.')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
      await dialog.getByRole('button', { name: 'Close review' }).click();
      submitted = true;
      await page.getByRole('button', { name: 'Review', exact: true }).click();
    }
    if (legacy) {
      const surface = dialog.locator('.admin-project-reports-editor');
      const body = dialog.locator('.admin-project-reports-review-body');
      await expect(surface).toHaveCSS('overflow-y', 'auto');
      await expect(body).toHaveCSS('overflow-y', 'visible');
      const bounds = await surface.boundingBox();
      const scrollBefore = await page.evaluate(() => window.scrollY);
      await page.mouse.move(bounds.x + 24, bounds.y + bounds.height / 2);
      await page.mouse.wheel(0, 2400);
      await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeInViewport({ ratio: 1 });
      expect(await surface.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    }
    const nextSteps = dialog.getByLabel('Recommended next steps');
    await expect(nextSteps).toHaveValue(notes.nextSteps);
    await nextSteps.fill('Compare 20 readings against a reference sensor');
    await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Save edits' }).click();
    await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Squad preview' })).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByText('Compare 20 readings against a reference sensor')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close review' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeFocused();
    await expect(page.getByText('Report publication is locked')).toBeVisible();
    await expect(page.getByRole('link', { name: /Final Judging & Results/ })).toHaveAttribute('href', '#admin/deliberation');
    await expect(page.getByRole('button', { name: /Publish selected/ })).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: `Select ${squad.name} for publication` })).toHaveCount(0);
    canPublish = true;
    await page.getByRole('button', { name: 'Refresh list' }).click();
    await page.getByRole('checkbox', { name: `Select ${squad.name} for publication` }).check();
    await page.getByRole('button', { name: 'Publish selected (1)' }).click();
    await expect(page.getByText('1 of 1 selected reports published.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Squad report status' })).toContainText('Lead email queued');
  });
}

test('assigned judge consolidates prefilled scorecard feedback after judging closes', async ({ page }) => {
  const user = { id: 'judge', email: 'judge@example.test', fullName: 'Judge', role: 'judge', profileComplete: true };
  const assignment = { id: 'team', name: 'Test Squad', title: 'Field monitor', status: 'draft', submitted: false };
  let assignmentsUnavailable = true;
  const notes = { strengths: 'Clear prototype', improvements: 'Calibrate the sensor', nextSteps: 'Test under load' };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'judge-session');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/judge/teams') return route.fulfill({ json: { success: true, stageOpen: false, totalTeams: 0, teams: [] } });
    if (url.pathname === '/api/judge/project-reports') {
      if (route.request().method() === 'GET') return assignmentsUnavailable
        ? route.fulfill({ status: 503, json: { error: 'Assignments temporarily unavailable.' } })
        : route.fulfill({ json: { reports: [assignment] } });
      const request = route.request().postDataJSON();
      if (request.action === 'detail') return route.fulfill({ json: {
        project: { teamName: assignment.name, title: assignment.title, summary: 'Measures water levels.', artifacts: {}, rounds: [] },
        report: { revision: 0, status: 'draft', notes },
        hasOtherReviewers: true,
        comments: [{ round: 'floor', ...notes }, { round: 'floor', strengths: 'Readable telemetry' }],
      } });
      expect(request).toMatchObject({ action: 'submit', teamId: assignment.id, revision: 0,
        notes: { ...notes, nextSteps: 'Compare readings against a reference sensor' } });
      return route.fulfill({ json: { revision: 1 } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#judge`);
  await expect(page.getByRole('alert').filter({ hasText: 'Assignments temporarily unavailable.' })).toBeVisible();
  await expect(page.getByText('No project reports are assigned to you.')).toHaveCount(0);
  assignmentsUnavailable = false;
  await page.getByRole('button', { name: 'Retry project report assignments' }).click();
  await page.getByRole('button', { name: 'Review feedback' }).click();
  const dialog = page.getByRole('dialog', { name: 'Test Squad report' });
  await expect(dialog.getByLabel('What worked')).toHaveValue(notes.strengths);
  await dialog.getByText('Project and submitted scorecards', { exact: true }).click();
  await expect(dialog.getByText(/Readable telemetry/)).toBeVisible();
  await dialog.getByLabel('Recommended next steps').fill('Compare readings against a reference sensor');
  await page.keyboard.press('Escape');
  await expect(dialog.getByText('Discard unsaved changes?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await dialog.getByRole('button', { name: 'Submit feedback' }).click();
  await expect(page.getByText('Feedback submitted for organizer review.')).toBeVisible();
  await expect(page.getByText('Submitted to organizers')).toBeVisible();
});
