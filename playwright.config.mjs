import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
process.env.VALIDATION_TEST_URL ??= origin;
process.env.SUBMISSION_TEST_URL ??= origin;

export default defineConfig({
  testDir: './frontend/test',
  testMatch: '**/*.spec.mjs',
  use: { channel: 'chrome' },
  webServer: {
    command: 'pnpm --filter vayuthon-frontend exec astro dev --host 0.0.0.0 --port 4321',
    url: origin,
    reuseExistingServer: !process.env.CI,
  },
});
