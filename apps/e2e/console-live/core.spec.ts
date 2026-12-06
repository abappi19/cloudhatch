import { expect, test } from '@playwright/test'

// Signs in as the admin the setup made (CLOUDHATCH_USER, default admin, and CLOUDHATCH_PASSWORD), then the
// flows a new user takes first, all against the real API.
const next = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Next' }).click()

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

test('the services menu lists the core services', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Services', { exact: true }).click()
  const menu = page.getByRole('navigation', { name: 'Services' })
  for (const name of ['Instances', 'Buckets', 'VPCs', 'Access keys']) await expect(menu.getByRole('link', { name: new RegExp(name) }).first()).toBeVisible()
})

test('create a VPC, and it is listed', async ({ page }) => {
  const name = `live-${Date.now() % 100000}`
  await page.goto('/vpcs')
  await page.getByRole('link', { name: 'Create vpc' }).first().click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Address range (CIDR)').fill('10.42.0.0/16')
  await next(page)
  await page.getByRole('button', { name: 'Create VPC' }).click()
  await expect(page.getByRole('row', { name: new RegExp(name) })).toBeVisible()
})

test('make an access key, and see its secret once', async ({ page }) => {
  await page.goto('/access-keys')
  await page
    .getByRole('link', { name: /Create/ })
    .first()
    .click()
  await page.getByLabel('Name').fill('ci')
  await page
    .getByRole('button', { name: /Create/ })
    .last()
    .click()
  await expect(page.getByText(/aws configure|Secret/i).first()).toBeVisible()
})
