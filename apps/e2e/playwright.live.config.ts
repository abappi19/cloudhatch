import { defineConfig, devices } from '@playwright/test'

// The console's core flows against a running cloudhatch (the real API, the console it serves):
// CLOUDHATCH_URL=http://localhost:8080 CLOUDHATCH_PASSWORD=… bunx playwright test -c playwright.live.config.ts
export default defineConfig({
  testDir: 'console-live',
  reporter: 'list',
  workers: 1,
  use: { baseURL: process.env.CLOUDHATCH_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
