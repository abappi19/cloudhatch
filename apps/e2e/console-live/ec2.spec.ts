import { expect, type Page, test } from '@playwright/test'

// The EC2 core flow in the console against a running cloudhatch (src/live-stack.ts gives one on a fake
// Incus): a key pair, a VPC, a subnet and a security group, an instance launched into them, stopped and
// started, its root disk grown, a volume attached and an elastic IP, then terminated.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
// Subnets can't overlap anywhere in the cluster, so each run takes its own range.
const range = `10.${100 + (run % 150)}`

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

test('an instance in its own VPC, subnet and security group, from launch to terminate', async ({ page }) => {
  test.setTimeout(120_000)
  const vpc = `vpc-${run}`
  const subnet = `web-${run}`
  const name = `app-${run}`

  await page.goto('/key-pairs/new')
  await page.getByLabel('Name').fill(`key-${run}`)
  await page
    .getByRole('button', { name: /Create/ })
    .last()
    .click()
  await expect(page.getByText('Save the private key now')).toBeVisible()

  await page.goto('/vpcs/new')
  await page.getByLabel('Name').fill(vpc)
  await page.getByLabel('Address range (CIDR)').fill(`${range}.0.0/16`)
  await next(page)
  await page.getByRole('button', { name: 'Create VPC' }).click()
  await expect(page.getByRole('row', { name: new RegExp(vpc) })).toBeVisible()

  await page.goto('/subnets/new')
  await page.getByLabel('VPC').selectOption({ label: `${vpc} (${range}.0.0/16)` })
  await page.getByLabel('Name').fill(subnet)
  await page.getByLabel('Address range (CIDR)').fill(`${range}.1.0/24`)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create subnet' }).click()
  await expect(page.getByRole('row', { name: new RegExp(subnet) })).toContainText('available', { timeout: 20_000 })

  await page.goto('/security-groups/new')
  await page.getByLabel('VPC').selectOption({ label: vpc })
  await page.getByLabel('Name', { exact: true }).fill(`sg-${run}`)
  await next(page)
  await next(page) // the inbound rules it starts with
  await page.getByRole('button', { name: 'Create security group' }).click()
  await expect(page).toHaveURL(/\/security-groups$/)

  await page.goto('/instances')
  await page.getByRole('link', { name: 'Launch instance' }).first().click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Debian 12').check()
  await next(page)
  await page.getByLabel('t-small').check()
  await next(page)
  await page.getByLabel('Key pair').selectOption(`key-${run}`)
  await next(page)
  await page.getByLabel('VPC').selectOption({ label: `${vpc} (${range}.0.0/16)` })
  await page.getByLabel('Subnet').selectOption({ label: `${subnet} (${range}.1.0/24)` })
  await page.getByLabel(`sg-${run}`).check()
  await next(page)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Launch instance' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 30_000 })

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText('stopped', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  const instanceUrl = page.url()

  await page.goto('/volumes/new')
  await page.getByLabel('Name').fill(`data-${run}`)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create volume' }).click()
  await expect(page.getByRole('row', { name: new RegExp(`data-${run}`) })).toContainText('available', { timeout: 20_000 })

  const address = `203.0.113.${run % 200}`
  await page.goto('/elastic-ips/new')
  await page.getByLabel('Public address').fill(address)
  await next(page)
  await page
    .getByRole('button', { name: /Create|Allocate/ })
    .last()
    .click()
  await expect(page.getByRole('row', { name: new RegExp(address.replaceAll('.', '\\.')) })).toBeVisible()

  // From the instance's page: grow the root disk, attach the volume, give it the elastic IP.
  await page.goto(instanceUrl)
  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByLabel('Root disk (GB)').fill('30')
  await page.getByRole('button', { name: 'Grow root disk' }).click()
  await expect(page.getByText('30 GB')).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Volume').selectOption({ label: `data-${run} (20 GiB)` })
  await page.getByRole('button', { name: 'Attach volume' }).click()
  await expect(page.getByRole('row', { name: new RegExp(`data-${run}`) })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Networking' }).click()
  await page.getByLabel('Elastic IP').selectOption({ label: address })
  await page.getByRole('button', { name: 'Associate' }).click()
  // The address forwards once its job is done; the page shows it on the next load.
  await expect(async () => {
    await page.reload()
    await page.getByRole('tab', { name: 'Networking' }).click()
    await expect(page.locator('dd', { hasText: address })).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 30_000 })

  await page.goto(instanceUrl)
  await page
    .getByRole('button', { name: /Terminate/ })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill(name)
  await dialog.getByRole('button', { name: 'Terminate' }).click()
  await expect(page.getByText(/terminated/).first()).toBeVisible({ timeout: 30_000 })
})
