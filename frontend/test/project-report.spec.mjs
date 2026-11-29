import { test, expect } from '@playwright/test';

const origin = process.env.SUBMISSION_TEST_URL || 'http://127.0.0.1:4321';

const floor = { kind: 'floor', count: 2, total: 80, innovation: 20, execution: 20, demonstration: 20, impact: 20 };
const pilots = [
  {
    title: 'Field monitor',
    summary: 'A low-cost sensor measures water levels and sends alerts when they rise above a set threshold.',
    rounds: [floor],
    notes: {
      strengths: 'The prototype translated a live water-level change into a visible alert. The dashboard made it easy to identify which sensor triggered the alert.',
      improvements: 'Calibrate against a reference gauge so the alert threshold reflects actual depth. Add an offline status so a disconnected sensor cannot be mistaken for a safe reading.',
      nextSteps: 'Compare 20 readings with a reference gauge and aim for at least 18 within 2 cm. Then disconnect the sensor and verify the dashboard flags the data as stale.',
    },
  },
  {
    title: 'Clinic queue',
    summary: 'A check-in tool helps clinic staff see which patients are waiting and call the next patient.',
    rounds: [floor, { kind: 'final', count: 3, total: 89, innovation: 21, execution: 23, demonstration: 23, impact: 22 }],
    notes: {
      strengths: 'The demo covered check-in through consultation. The staff view surfaced waiting time alongside queue position.',
      improvements: 'Handle simultaneous calls from two desks to avoid duplicate assignments. Limit the information shown in the waiting room to protect patient privacy.',
      nextSteps: 'Run 10 scripted trials with two desks calling at the same time and confirm each ticket is assigned once. Then have a staff volunteer test the recovery flow.',
    },
  },
  {
    title: 'Campus repair tracker',
    summary: 'Students can file maintenance requests and track their status.',
    rounds: [],
    notes: {
      strengths: 'The submission defines a clear workflow from reporting a fault to tracking its resolution. The project summary identifies a specific campus user group.',
      improvements: 'The submission describes the workflow, and a recorded walkthrough would let reviewers verify it. Define a staff handoff so requests have a clear owner.',
      nextSteps: 'Record a walkthrough showing one request submitted, assigned, and resolved. Ask a volunteer to complete the same flow and record where they need help.',
    },
  },
];

for (const pilot of pilots) {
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
            rounds: pilot.rounds,
          },
          notes: pilot.notes,
          publishedAt: '2026-11-28T20:00:00Z',
        } : null;
        return route.fulfill({ json: { report } });
      }
      return route.fulfill({ json: { success: true } });
    });

    const loadDashboard = () => Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/squad/project-report')),
      page.goto(`${origin}/dashboard/#squad`),
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadDashboard();
    const report = page.locator('#project-report');
    await expect(report).toHaveCount(0);
    published = true;
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/squad/project-report')),
      page.reload(),
    ]);
    if (pilot.rounds.length) {
      await expect(report).toContainText('Floor evaluation · 80/100');
      await expect(report.getByRole('heading', { name: /Final evaluation/ })).toHaveCount(pilot.rounds.length - 1);
    } else {
      await expect(report).toContainText('Jury evaluation unavailable.');
    }
    await expect(report).toContainText(pilot.notes.nextSteps);
    await expect(report).toContainText('Published 29 Nov 2026');
    await expect(report.getByRole('link', { name: 'Repository' })).toHaveAttribute('href', 'https://example.test/source');
    await expect(report.getByRole('link', { name: 'Unsafe demo link' })).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(report).toBeHidden();
    const printable = page.locator('.project-report-print');
    await expect(printable).toBeVisible();
    await expect(printable).toContainText(pilot.title);
    await expect(printable).toContainText(pilot.notes.nextSteps);
    const pdf = await page.pdf({ format: 'A4' });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
    await testInfo.attach(pilot.title, { body: pdf, contentType: 'application/pdf' });
  });
}

test('organizer generates, reviews and publishes a selected report batch', async ({ page }) => {
  const user = { id: 'admin', email: 'admin@example.test', fullName: 'Organizer', role: 'admin', profileComplete: true };
  const squad = { id: 'team', name: 'Test Squad', title: 'Field monitor', status: 'missing', revision: null, notifiedAt: null, notificationStatus: 'missing' };
  let notes = {};
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'organizer-session');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/project-reports') {
      const list = () => route.fulfill({ json: { canPublish: true, squads: [squad] } });
      if (route.request().method() === 'GET') return list();
      const request = route.request().postDataJSON();
      switch (request.action) {
        case 'generate':
          Object.assign(squad, { status: 'draft', revision: 0 });
          return list();
        case 'detail':
          return route.fulfill({ json: {
            report: { status: squad.status, revision: squad.revision, notes },
            project: { teamName: squad.name, title: squad.title, summary: 'Measures water levels.', artifacts: {}, rounds: [] },
            comments: [],
          } });
        case 'approve':
          expect(request.revision).toBe(0);
          notes = request.notes;
          Object.assign(squad, { status: 'approved', revision: 1 });
          return route.fulfill({ json: {} });
        case 'publish_batch':
          expect(request.batch).toEqual([{ teamId: squad.id, revision: 1 }]);
          Object.assign(squad, { status: 'published', revision: 2, notificationStatus: 'queued' });
          return route.fulfill({ json: { publishedCount: 1, failures: [] } });
      }
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dashboard/#admin/submissions?tab=reports`);
  await expect(page.getByRole('heading', { name: 'Project reports' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search reports' });
  await search.fill('unknown project');
  await expect(page.getByText('No reports match your search and filter.')).toBeVisible();
  await search.fill('field monitor');
  await page.getByRole('button', { name: 'Generate drafts' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const source = page.locator('details[open]').filter({ has: page.getByText('Project and jury scores', { exact: true }) });
  await expect(source.getByText('Jury evaluation unavailable.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Test Squad report' })).toBeFocused();
  const panel = page.locator('.admin-project-reports');
  expect(await panel.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
    await panel.evaluate(element => element.clientWidth),
  );
  await page.getByLabel('What worked').fill('Clear prototype');
  await page.getByLabel('Priority improvements').fill('Calibrate the sensor');
  await page.getByLabel('Recommended next steps').fill('Compare readings against a reference sensor');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  const preview = page.locator('details[open]').filter({ has: page.getByText('Squad report preview', { exact: true }) });
  await expect(preview.getByText('Compare readings against a reference sensor')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select Test Squad for publication' }).check();
  await page.getByRole('button', { name: 'Publish selected (1)' }).click();
  await expect(page.getByText('1 of 1 selected reports published.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Squad report status' })).toContainText('Lead email queued');
});
