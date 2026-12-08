import { defineConfig } from '@playwright/test';

/**
 * Browser tests: a real Chrome opens the real app on a phone-size screen.
 * `npm run test:e2e` (in apps/web) starts the API on port 4100 (fresh demo data) and the web app on port 5273, then runs the tests.
 * These ports differ from `npm run dev` (4000 and 5173), so both can run at the same time.
 *
 * Browser: by default Playwright's own Chromium (run `npx playwright install chromium` once).
 * To use another Chrome, set E2E_CHROME_PATH to its file. If Chrome stops with a sandbox error (for example as root in a container), set E2E_NO_SANDBOX=1.
 */
const API_PORT = process.env.E2E_API_PORT ?? '4100';
const WEB_PORT = process.env.E2E_WEB_PORT ?? '5273';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // One worker, and the tests of a file run in order: they share one login, because the refresh cookie turns over at every page load.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.E2E_CHROME_PATH || undefined,
      args: process.env.E2E_NO_SANDBOX ? ['--no-sandbox'] : [],
    },
  },
  webServer: [
    {
      command: 'node e2e/start-api.mjs',
      url: `http://127.0.0.1:${API_PORT}/healthz`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_DEV_API_TARGET: `http://127.0.0.1:${API_PORT}` },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
