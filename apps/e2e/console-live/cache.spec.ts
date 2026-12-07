import { expect, type Page, test } from '@playwright/test'

// A Valkey cache in the console against a running cloudhatch (src/live-stack.ts): create, list, open, delete.
// On a fake Incus the cache may not reach running, so the spec checks the page and the state it shows, not that.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
const range = `10.${60 + (run % 30)}` // subnets can't overlap anywhere in the cluster

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

test('create a Valkey cache, open it, and delete it once it can be', async ({ page }) => {
  const vpc = `cvpc-${run}`
  const subnet = `csub-${run}`
  const name = `cache-${run}`
  await page.goto('/vpcs/new')
  await page.getByLabel('Name').fill(vpc)
  await page.getByLabel('Address range (CIDR)').fill(`${range}.0.0/16`)
  await next(page)
  await page.getByRole('button', { name: 'Create VPC' }).click()
  await page.goto('/subnets/new')
  await page.getByLabel('VPC').selectOption({ label: `${vpc} (${range}.0.0/16)` })
  await page.getByLabel('Name').fill(subnet)
  await page.getByLabel('Address range (CIDR)').fill(`${range}.1.0/24`)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create subnet' }).click()
  await expect(page.getByRole('row', { name: new RegExp(subnet) })).toContainText('available', { timeout: 20_000 })

  await page.goto('/valkey/new')
  await page.getByLabel('Name').fill(name)
  await next(page)
  await next(page)
  await page.getByLabel('Subnet').selectOption({ label: `${subnet} (${range}.1.0/24)` })
  await next(page)
  await page.getByRole('button', { name: /^Create/ }).click()
  await page.getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText(/Something went wrong|not found/i)).toHaveCount(0)

  // The Connect tab shows the address and the command, and keeps the password hidden until it is revealed.
  await page.getByRole('tab', { name: 'Connect' }).click()
  await expect(page.getByText('--user default')).toBeVisible()
  await expect(page.getByLabel('Hidden password')).toBeVisible()
  await page.getByRole('button', { name: 'Reveal' }).click()
  await expect(page.getByLabel('Hidden password')).toHaveCount(0)
  await expect(page.getByText(/^redis:\/\/default:/)).toBeVisible()
  await page.getByRole('button', { name: 'Hide' }).click()
  await expect(page.getByLabel('Hidden password')).toBeVisible()
  await page.getByRole('tab', { name: 'Details' }).click()

  await page.getByRole('button', { name: 'Delete' }).first().click()
  await page.getByRole('dialog').getByRole('textbox').fill(name)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Delete/ })
    .click()
  // A cache still being made can't be deleted; the page then shows the API's reason instead of failing.
  await expect(page.getByText('The service must be available, stopped or failed').or(page.locator('main').getByText('deleting'))).toBeVisible()
})
