import { expect, test } from '@playwright/test'

// "Create new ..." on the create pages that pick an existing resource, against a running cloudhatch on a fake Incus:
// a VPC made from the create subnet page, then a subnet made from the create Postgres page.
const next = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
const range = `10.${90 + (run % 30)}`

test('make a VPC from the create subnet page, then a subnet from the create Postgres page', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)

  await page.goto('/subnets/new')
  await page.getByLabel('VPC', { exact: true }).selectOption({ label: '+ Create new VPC' })
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name').fill(`net-${run}`)
  await dialog.getByLabel('IPv4 CIDR block', { exact: true }).fill(`${range}.0.0/16`)
  await dialog.getByLabel('VPC only').check()
  await dialog.getByRole('button', { name: 'Create VPC' }).click()
  await expect(page.getByLabel('VPC', { exact: true }).locator('option:checked')).toHaveText(`net-${run} (${range}.0.0/16)`, { timeout: 20_000 })
  await page.getByLabel('Name', { exact: true }).fill(`first-${run}`)
  await page.getByLabel('Address range (CIDR)').fill(`${range}.1.0/24`)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create subnet' }).click()
  await expect(page.getByRole('row', { name: new RegExp(`first-${run}`) })).toBeVisible()

  await page.goto('/postgres/new')
  await page.getByLabel('Name', { exact: true }).fill(`db-${run}`)
  await next(page)
  await next(page)
  await page.getByLabel('Subnet', { exact: true }).selectOption({ label: '+ Create new subnet' })
  await dialog.getByLabel('VPC').selectOption({ label: `net-${run} (${range}.0.0/16)` })
  await dialog.getByLabel('Subnet name').fill(`db-${run}`)
  await dialog.getByLabel('IPv4 subnet CIDR block').fill(`${range}.2.0/24`)
  await dialog.getByRole('button', { name: 'Create subnet' }).click()
  await expect(page.getByLabel('Subnet', { exact: true }).locator('option:checked')).toHaveText(`db-${run} (${range}.2.0/24)`, { timeout: 20_000 })
})
