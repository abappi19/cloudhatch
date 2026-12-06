import { defineConfig, devices } from '@playwright/test'

// The console's core flows against a running cloudhatch (the real API, the console it serves):
// It starts its own cloudhatch on a fake Incus (build apps/console first), or uses CLOUDHATCH_URL and
// CLOUDHATCH_PASSWORD when set: bunx playwright test -c playwright.live.config.ts
export default defineConfig({
  testDir: 'console-live',
  globalSetup: './src/live-global-setup.ts',
  reporter: 'list',
  workers: 1,
  use: { baseURL: process.env.CLOUDHATCH_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
