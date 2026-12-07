import { expect, type Page, test } from '@playwright/test'

// More of the EC2 and VPC surface in the console against a running cloudhatch (src/live-stack.ts):
// editing a security group's rules, a volume snapshot and its restore, and two instances in one subnet.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
const range = `10.${100 + ((run + 37) % 150)}` // subnets can't overlap anywhere in the cluster

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

async function vpcWithSubnet(page: Page, vpc: string, subnet: string) {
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
}

async function launch(page: Page, name: string, vpc: string, subnet: string) {
  await page.goto('/instances')
  await page.getByRole('link', { name: 'Launch instance' }).first().click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Debian 12').check()
  await next(page)
  await next(page)
  await next(page)
  await page.getByText('Advanced: use your own').click()
  await page.getByLabel('VPC').selectOption({ label: `${vpc} (${range}.0.0/16)` })
  await page.getByLabel('Subnet').selectOption({ label: `${subnet} (${range}.1.0/24)` })
  await next(page)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Launch instance' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Networking' }).click()
  const ip = page.locator('dt', { hasText: 'Private IP' }).locator('xpath=following-sibling::dd[1]')
  await expect(ip).toHaveText(new RegExp(`^${range.replace('.', '\\.')}\\.1\\.\\d+$`))
  return ip.innerText()
}

test('two instances in one subnet get their own addresses in it', async ({ page }) => {
  test.setTimeout(120_000)
  await vpcWithSubnet(page, `two-${run}`, `two-a-${run}`)
  const first = await launch(page, `one-${run}`, `two-${run}`, `two-a-${run}`)
  const second = await launch(page, `other-${run}`, `two-${run}`, `two-a-${run}`)
  expect(second).not.toBe(first)
})

test('add a rule to a security group, then remove it', async ({ page }) => {
  await page.goto('/vpcs/new')
  await page.getByLabel('Name').fill(`sgv-${run}`)
  await page.getByLabel('Address range (CIDR)').fill(`10.${(run % 90) + 1}.0.0/16`)
  await next(page)
  await page.getByRole('button', { name: 'Create VPC' }).click()
  await page.goto('/security-groups/new')
  await page.getByLabel('VPC').selectOption({ label: `sgv-${run}` })
  await page.getByLabel('Name', { exact: true }).fill(`rules-${run}`)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create security group' }).click()
  await page.getByRole('link', { name: `rules-${run}` }).click()
  await page.getByRole('tab', { name: 'Rules' }).click()

  await page.getByLabel('Type').first().selectOption('tcp')
  await page.getByLabel('Port range').first().fill('8080')
  await page.getByLabel('Source').fill('10.0.0.0/8')
  await page.getByRole('button', { name: 'Add rule' }).first().click()
  await expect(page.getByText('tcp 8080 from 10.0.0.0/8')).toBeVisible()
  await page.getByRole('button', { name: 'Remove tcp 8080 from 10.0.0.0/8' }).click()
  await expect(page.getByText('tcp 8080 from 10.0.0.0/8')).toHaveCount(0)
})

test('snapshot a volume, then restore it', async ({ page }) => {
  const volume = `snap-${run}`
  await page.goto('/volumes/new')
  await page.getByLabel('Name').fill(volume)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create volume' }).click()
  await expect(page.getByRole('row', { name: new RegExp(volume) })).toContainText('available', { timeout: 20_000 })

  await page.goto('/snapshots/new')
  await page.getByLabel('Volume').selectOption((await page.locator('option', { hasText: volume }).getAttribute('value'))!)
  await page.getByLabel('Name').fill(`${volume}-1`)
  await next(page)
  await page
    .getByRole('button', { name: /Create/ })
    .last()
    .click()
  await expect(page.getByRole('row', { name: new RegExp(`${volume}-1`) })).toContainText('available', { timeout: 20_000 })
  await page.getByRole('link', { name: `${volume}-1` }).click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText(`Restoring the volume from ${volume}-1.`)).toBeVisible()
  await page.goto('/volumes')
  await expect(page.getByRole('row', { name: new RegExp(volume) }).first()).toContainText('available', { timeout: 20_000 })
})
