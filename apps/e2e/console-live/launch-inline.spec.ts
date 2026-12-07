import { expect, test } from '@playwright/test'

// The launch wizard's "Create new ..." links, against a running cloudhatch (src/live-stack.ts gives one on a fake
// Incus): a key pair, a VPC with its subnet and a security group made inside the wizard, then the launch uses them.
const next = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
const range = `10.${60 + (run % 30)}` // subnets can't overlap anywhere in the cluster

test('create a key pair, VPC with subnet and security group inside the launch wizard, then launch', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)

  await page.goto('/instances/new')
  await page.getByLabel('Name').fill(`inline-${run}`)
  await page.getByLabel('Debian 12').check()
  await next(page)
  await page.getByLabel('t2.small').check()
  await next(page)

  // The key pair: made in a dialog, its private key downloaded at once, and selected.
  await page.getByLabel('Key pair', { exact: true }).selectOption({ label: '+ Create new key pair' })
  await page.getByRole('dialog').getByLabel('Key pair name').fill(`key-${run}`)
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Create key pair' }).click()
  expect((await download).suggestedFilename()).toBe(`key-${run}.pem`)
  await expect(page.getByLabel('Key pair', { exact: true })).toHaveValue(/key-/)
  await expect(page.getByLabel('Key pair', { exact: true }).locator('option:checked')).toHaveText(`key-${run}`)
  await next(page)

  // The VPC and its first subnet, then a security group in it; the wizard keeps what was typed and chosen.
  await page.getByText('Advanced: use your own').click()
  await page.getByLabel('VPC', { exact: true }).selectOption({ label: '+ Create new VPC' })
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name').fill(`vpc-${run}`)
  await dialog.getByLabel('IPv4 CIDR block', { exact: true }).fill(`${range}.0.0/16`)
  await dialog.getByLabel('Subnet IPv4 CIDR block').fill(`${range}.1.0/24`)
  await dialog.getByRole('button', { name: 'Create VPC' }).click()
  await expect(page.getByLabel('VPC', { exact: true }).locator('option:checked')).toHaveText(`vpc-${run} (${range}.0.0/16)`, { timeout: 40_000 })
  await expect(page.getByLabel('Subnet', { exact: true }).locator('option:checked')).toHaveText(`vpc-${run}-a (${range}.1.0/24)`)

  await page.getByLabel('Subnet', { exact: true }).selectOption({ label: '+ Create new subnet' })
  await dialog.getByLabel('Subnet name').fill(`extra-${run}`)
  await dialog.getByLabel('IPv4 subnet CIDR block').fill(`${range}.2.0/24`)
  await dialog.getByRole('button', { name: 'Create subnet' }).click()
  await expect(page.getByLabel('Subnet', { exact: true }).locator('option:checked')).toHaveText(`extra-${run} (${range}.2.0/24)`, { timeout: 40_000 })

  await page.getByRole('button', { name: '+ Create new security group' }).click()
  await dialog.getByLabel('Security group name').fill(`sg-${run}`)
  await dialog.getByLabel('Allow HTTPS traffic from the internet (TCP 443)').check()
  await dialog.getByRole('button', { name: 'Create security group' }).click()
  await expect(page.getByLabel(`sg-${run}`)).toBeChecked()
  await next(page)
  await next(page)
  await next(page)

  await page.getByRole('button', { name: 'Launch instance' }).click()
  await expect(page.getByRole('heading', { name: `inline-${run}` })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
})
