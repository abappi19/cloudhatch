import { expect, type Page, test } from '@playwright/test'

// Scheduled jobs, container registries and static websites against the mock layer.

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()

test('a scheduled job: create one that calls a URL, then see a schedule’s run history', async ({ page }) => {
  await page.goto('/schedules/new')
  await page.getByLabel('Name').fill('ping')
  await page.getByLabel('When (cron expression)').fill('0 3 *')
  await expect(page.getByText('needs five fields')).toBeVisible()
  await page.getByRole('button', { name: 'Every 15 minutes' }).click()
  await expect(
    page
      .getByText(/Next runs, in/)
      .locator('..')
      .getByRole('listitem'),
  ).toHaveCount(5)
  await next(page)
  await next(page)
  await expect(page.getByText('Use an https:// address.')).toBeVisible()
  await page.getByLabel('URL', { exact: true }).fill('https://example.org/ping')
  await next(page)
  await expect(page.locator('dl')).toContainText('*/15 * * * *')
  await page.getByRole('button', { name: 'Create schedule' }).click()
  await page.getByRole('link', { name: 'nightly-report' }).click()
  await page.getByRole('tab', { name: 'Runs' }).click()
  await expect(page.getByRole('cell', { name: 'HTTP 503 Service Unavailable' })).toBeVisible()
})

test('a registry shows docker login, push and pull, and makes an API token for it', async ({ page }) => {
  await page.goto('/registries')
  await page.getByRole('link', { name: 'images' }).click()
  await page.getByRole('tab', { name: 'Push and pull' }).click()
  await expect(page.getByText('docker login images.registry.example.org -u admin')).toBeVisible()
  await expect(page.getByText('docker push images.registry.example.org/my-app:latest')).toBeVisible()
  await page.getByRole('button', { name: 'Create API token' }).click()
  await expect(page.getByText("echo 'chtk_mock0123456789' | docker login images.registry.example.org")).toBeVisible()
})

test('a static website: the TXT record to add, Verify, then the certificate, and Purge', async ({ page }) => {
  await page.goto('/sites')
  await page.getByRole('link', { name: 'www.example.org' }).click()
  await page.getByRole('tab', { name: 'Hostname' }).click()
  await expect(page.getByText('_cloudhatch-verify.www.example.org')).toBeVisible()
  await page.getByRole('button', { name: 'Verify', exact: true }).click()
  await expect(page.getByText('Verified. The certificate comes next.')).toBeVisible()
  await page.getByRole('tab', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Purge cache' }).click()
  await expect(page.getByText('Emptying the cache on every edge node.')).toBeVisible()
})
