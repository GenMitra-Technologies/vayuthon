import { test, expect } from '@playwright/test';

const origin = process.env.SUBMISSION_TEST_URL || 'http://127.0.0.1:4321';

test('released squad report displays jury results and isolates the printable copy', async ({ page }) => {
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
          title: 'Field monitor', teamName: team.teamName, summary: 'Measures water levels.',
          artifacts: { Repository: 'https://example.test/source', 'Unsafe demo link': 'javascript:alert(1)' },
          rounds: [{ kind: 'floor', count: 2, total: 80, innovation: 20, execution: 20, demonstration: 20, impact: 20 }],
        },
        notes: { strengths: 'Clear demo', improvements: 'Calibrate the sensor', nextSteps: 'Test during heavy rainfall' },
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
  await expect(report).toContainText('Floor evaluation · 80/100');
  await expect(report).toContainText('Test during heavy rainfall');
  await expect(report.getByRole('link', { name: 'Repository' })).toHaveAttribute('href', 'https://example.test/source');
  await expect(report.getByRole('link', { name: 'Unsafe demo link' })).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeHidden();
  const printable = page.locator('.project-report-print');
  await expect(printable).toBeVisible();
  await expect(printable).toContainText('Field monitor');
});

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

  await page.goto(`${origin}/dashboard/#admin/submissions?tab=reports`);
  await expect(page.getByRole('heading', { name: 'Project reports' })).toBeVisible();
  await page.getByRole('button', { name: 'Generate drafts' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByText('Jury evaluation unavailable.')).toBeVisible();
  await page.getByLabel('What worked').fill('Clear prototype');
  await page.getByLabel('Priority improvements').fill('Calibrate the sensor');
  await page.getByLabel('Recommended next steps').fill('Compare readings against a reference sensor');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select Test Squad for publication' }).check();
  await page.getByRole('button', { name: 'Publish selected (1)' }).click();
  await expect(page.getByText('1 of 1 selected reports published.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Squad report status' })).toContainText('Lead email queued');
});
