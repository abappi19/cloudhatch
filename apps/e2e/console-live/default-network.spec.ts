import { expect, type Page, test } from '@playwright/test'

// A launch with only a name, an image and a type, against a running cloudhatch on a fake Incus: cloudhatch makes the
// default VPC, subnet and security group once, makes a key pair when the project has none, and the Connect tab shows
// the ssh command. A second launch reuses all of it, and Allow SSH repairs a group that lost its SSH rule.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000

async function launchSimple(page: Page, name: string) {
  await page.goto('/instances/new')
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Debian 12').check()
  await next(page)
  await page.getByLabel('t2.small').check()
  await next(page)
  // Key pair step: an existing key pair is preselected; with none, launching makes default-key and downloads it.
  const noKeys = (await page.getByLabel('Key pair', { exact: true }).locator('option').count()) === 1
  await next(page)
  await expect(page.getByText(/default network, which cloudhatch makes/)).toBeVisible()
  await expect(page.getByLabel('VPC', { exact: true })).toBeHidden() // the Advanced fold is closed
  await next(page)
  await next(page)
  await next(page)
  const download = noKeys ? page.waitForEvent('download') : undefined
  await page.getByRole('button', { name: 'Launch instance' }).click()
  if (download) expect((await download).suggestedFilename()).toBe('default-key.pem')
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 40_000 })
}

test('launch with a name, image and type; the default network and key are made once and reused', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)

  await launchSimple(page, `plain-${run}`)
  await page.getByRole('link', { name: 'Connect' }).click()
  await expect(page.getByText(/ssh -i ".+\.pem" debian@\d+\.\d+\.\d+\.\d+/)).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0) // the default group lets SSH in

  await launchSimple(page, `again-${run}`)
  for (const [path, kind] of [
    ['/vpcs', 'VPC'],
    ['/subnets', 'subnet'],
    ['/security-groups', 'security group'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('row', { name: /default/ }), `one default ${kind}`).toHaveCount(1)
  }

  // Take the SSH rule away, and Connect warns and offers to put it back.
  await page.goto('/security-groups')
  await page.getByRole('link', { name: 'default' }).first().click()
  await page.getByRole('tab', { name: 'Rules' }).click()
  await page.getByRole('button', { name: 'Remove tcp 22 from 0.0.0.0/0' }).click()
  await expect(page.getByRole('button', { name: 'Remove tcp 22 from 0.0.0.0/0' })).toHaveCount(0)
  await page.goto('/instances')
  await page.getByRole('link', { name: `again-${run}` }).click()
  await page.getByRole('link', { name: 'Connect' }).click()
  await expect(page.getByRole('alert')).toContainText('let SSH (TCP port 22) in')
  await page.getByRole('button', { name: 'Allow SSH' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
