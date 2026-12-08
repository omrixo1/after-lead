import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:3099',
    video: 'off',
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 3099 --strictPort',
    url: 'http://127.0.0.1:3099/e2e/outline',
    // Test-server mode with a dead API port: e2e specs mock `/api`, nothing may reach the dev API (5001).
    env: {
      VITE_WMS_VISUAL_DESIGNER: 'true',
      AFTERLEAD_TEST_SERVER: '1',
      TEST_API_PORT: '5098',
      VITE_E2E_AUTH: '1',
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
})
