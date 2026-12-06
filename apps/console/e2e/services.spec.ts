import { expect, type Page, test } from '@playwright/test'

// DNS zones, snapshots, secrets and instance user data against the mock layer.

const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const go = async (page: Page, service: string) => {
  await page.keyboard.press('Control+k')
  await page.getByLabel('Service name').fill(service)
  await page.keyboard.press('Enter')
}

test('a DNS zone: create it, then add and delete a record set', async ({ page }) => {
  await page.goto('/dns-zones/new')
  await page.getByLabel('Domain').fill('lab.example.net')
  await next(page)
  await page.getByRole('button', { name: 'Create DNS zone' }).click()
  await page.getByRole('link', { name: 'lab.example.net' }).click()
  await page.getByRole('tab', { name: 'Records' }).click()
  await page.getByLabel('Name', { exact: true }).fill('www')
  await page.getByLabel('Values, one per line').fill('203.0.113.20')
  await page.getByRole('button', { name: 'Add record set' }).click()
  await expect(page.getByRole('row', { name: /www\.lab\.example\.net/ })).toBeVisible()
  await page
    .getByRole('row', { name: /www\.lab\.example\.net/ })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(page.getByRole('row', { name: /www\.lab\.example\.net/ })).toHaveCount(0)
})

test('a secret stays hidden until revealed, and takes a new version', async ({ page }) => {
  await page.goto('/secrets/new')
  await page.getByLabel('Name').fill('api/token')
  await next(page)
  await page.getByLabel('Value').fill('s3cret-value')
  await next(page)
  await expect(page.locator('dl')).toContainText('12 characters, hidden')
  await expect(page.locator('dl')).not.toContainText('s3cret-value')
  await page.getByRole('button', { name: 'Create secret' }).click()
  await page.getByRole('link', { name: 'api/token' }).click()
  await page.getByRole('tab', { name: 'Value' }).click()
  await expect(page.getByText('s3cret-value')).toHaveCount(0)
  await page.getByRole('button', { name: 'Reveal' }).click()
  await expect(page.getByText('s3cret-value')).toBeVisible()
  await page.getByLabel('New value').fill('rotated')
  await page.getByRole('button', { name: 'Save new version' }).click()
  await expect(page.getByText('Version 2')).toBeVisible()
})

test('an instance snapshot is taken and can be restored', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Console home' })).toBeVisible()
  await go(page, 'instance snapshots')
  await page.getByRole('link', { name: 'Create instance snapshot' }).first().click()
  await page.getByLabel('Instance').selectOption({ label: 'worker' })
  await page.getByLabel('Name').fill('nightly')
  await next(page)
  await page.getByRole('button', { name: 'Create instance snapshot' }).click()
  await page.getByRole('link', { name: 'nightly' }).click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Restoring the instance from nightly.')).toBeVisible()
})

test('an instance shows its user data to an editor', async ({ page }) => {
  await page.goto('/instances')
  await page.getByRole('link', { name: 'web-1' }).click()
  await expect(page.getByRole('heading', { name: 'User data' })).toBeVisible()
  await expect(page.getByText('#cloud-config')).toBeVisible()
})

test('a new access key shows its secret once, as a CLI profile and environment variables', async ({ page }) => {
  await page.goto('/access-keys/new')
  await page.getByLabel('Name (optional)').fill('ci')
  await page.getByRole('button', { name: 'Create access key' }).click()
  const profile = page.getByRole('figure').filter({ hasText: 'AWS CLI profile' })
  await expect(profile).toContainText('[profile cloudhatch-default]')
  await expect(profile).toContainText('aws_secret_access_key = mock-secret-0123456789abcdef')
  await expect(profile).toContainText('region = prj-0a1b2c3d4e5f60718')
  await expect(page.getByRole('figure').filter({ hasText: 'Environment variables' })).toContainText('export AWS_ENDPOINT_URL=http://localhost')
})

test('node maintenance: the plan, then progress until every instance moved, then end it', async ({ page }) => {
  await page.goto('/cluster')
  await page.getByRole('button', { name: 'Maintenance', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('row', { name: /build-cache.*No node has room/ })).toBeVisible()
  await dialog.getByRole('button', { name: 'Start maintenance' }).click()
  await expect(dialog.getByText(/Moving instances/)).toBeVisible()
  await expect(dialog.getByText('Every instance has moved.', { exact: false })).toBeVisible({ timeout: 15_000 })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'End maintenance' }).click()
  await expect(page.getByRole('button', { name: 'Maintenance', exact: true })).toBeVisible()
})
