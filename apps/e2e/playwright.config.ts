import { defineConfig, devices } from '@playwright/test'

// The console's browser tests (), against its mock layer (VITE_MOCK=1), so they need no API.
const PORT = Number(process.env.E2E_CONSOLE_PORT ?? 5182)

export default defineConfig({
  testDir: 'console',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `bunx vite --port ${PORT} --strictPort`,
    cwd: '../console',
    url: `http://localhost:${PORT}`,
    env: { VITE_MOCK: '1' },
    reuseExistingServer: !process.env.CI,
  },
})
