import { defineConfig, devices } from '@playwright/test'

/**
 * Performance budget e2e: production build against a local API and a seeded tenant (2 000 orders).
 * Ports 5098 / 3098 live only for the run; the database is the local `afterlead_perf_test`.
 */
export default defineConfig({
  testDir: './e2e-perf',
  timeout: 180_000,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3098', viewport: { width: 1440, height: 900 } },
  webServer: [
    {
      command: 'node ../scripts/perf-e2e-server.mjs api',
      url: 'http://127.0.0.1:5098/health',
      reuseExistingServer: false,
      timeout: 600_000,
    },
    {
      command: 'node ../scripts/perf-e2e-server.mjs app',
      url: 'http://127.0.0.1:3098/',
      reuseExistingServer: false,
      timeout: 600_000,
    },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
})
