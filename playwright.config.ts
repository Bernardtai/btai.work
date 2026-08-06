import { defineConfig, devices } from '@playwright/test';

/**
 * Mock E2E uses isolated API :8788 + web :5174 by default so daily `npm run dev`
 * on :8787/:5173 stays live (no SCRIPTED_PLANNER / MOCK pollution).
 *
 * Override with PLAYWRIGHT_WEB_BASE / PLAYWRIGHT_API_BASE if needed.
 */
const WEB_BASE = process.env.PLAYWRIGHT_WEB_BASE ?? 'http://localhost:5174';
const API_BASE = process.env.PLAYWRIGHT_API_BASE ?? 'http://localhost:8788';
const ISOLATED = process.env.PLAYWRIGHT_REUSE_DEV !== '1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  use: {
    baseURL: WEB_BASE,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    extraHTTPHeaders: {},
  },
  projects: [
    {
      name: 'chromium-mock',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /.*\.mock\.spec\.ts/,
    },
    {
      name: 'chromium-live',
      use: {
        ...devices['Desktop Chrome'],
        // Live smoke typically hits daily :5173/:8787 (MOCK off).
        baseURL: process.env.PLAYWRIGHT_LIVE_WEB_BASE ?? 'http://localhost:5173',
      },
      testMatch: /.*\.live\.spec\.ts/,
    },
  ],
  metadata: {
    apiBase: API_BASE,
  },
  ...(ISOLATED
    ? {
        webServer: [
          {
            command:
              'npm run db:migrate:e2e && npm run dev:e2e',
            url: `${API_BASE}/v1/health`,
            reuseExistingServer: !process.env.CI,
            timeout: 180_000,
          },
          {
            command: 'npm run dev:web:e2e',
            url: WEB_BASE,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ],
      }
    : {}),
});
