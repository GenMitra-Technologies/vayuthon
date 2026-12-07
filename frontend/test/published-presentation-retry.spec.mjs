import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const ok = (route, fields = {}) => route.fulfill({ json: { success: true, ...fields } });
const unavailable = route => route.fulfill({ status: 503, json: { success: false, error: 'Temporary failure.' } });
const userId = 'fixture-staff';

async function dashboard(page, role, hash, reply) {
  const user = { id: userId, email: 'staff@example.test', fullName: 'Fixture Staff', role, profileComplete: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user });
    if (url.pathname.startsWith('/api/')) return reply(route, url.pathname) || ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}




test('published presentation scores recover from a failed read without implying there are no results', async ({ page }) => {
  let ready = false;
  await dashboard(page, 'participant', 'presentation', (route, path) => {
    if (path === '/api/squad/overview') return ok(route, { team: { id: 'own-team', status: 'confirmed', teamName: 'Fixture Squad' } });
    if (path === '/api/squad/presentation/active') return ok(route, { enabled: false, published: true, config: {} });
    if (path === '/api/squad/presentation/results') {
      return ready ? ok(route, { published: true, results: [{ teamId: 'fixture-winner', teamName: 'Fixture Ranked Squad', finalScore: 8 }] }) : unavailable(route);
    }
  });
  await expect(page.getByRole('heading', { name: 'Final Presentation Peer Scores' })).toBeVisible();
  await expect(page.getByText('Couldn’t load final presentation scores.')).toBeVisible();
  await expect(page.getByText(/Final scores are being calculated|No final scores have been published/)).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Retry presentation scores' }).click();
  await expect(page.getByRole('row', { name: /Fixture Ranked Squad/ })).toBeVisible();
});
