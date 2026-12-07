import { expect, type Page, test } from '@playwright/test'

// The instance page's Connect tab, against a running cloudhatch on a fake Incus: the key pair, the login user
// and the ssh command of an instance with a key, the stopped state, and an instance launched without a key.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000

async function launch(page: Page, name: string, key?: string) {
  await page.goto('/instances/new')
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Debian 12').check()
  await next(page)
  await page.getByLabel('t2.small').check()
  await next(page)
  await page.getByLabel('Key pair', { exact: true }).selectOption(key ? key : { label: 'None' })
  for (let i = 0; i < 4; i++) await next(page)
  await page.getByRole('button', { name: 'Launch instance' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
}

test('the Connect tab shows the key, the user and the ssh command, and explains a stopped or keyless instance', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)

  await page.goto('/key-pairs/new')
  await page.getByLabel('Name').fill(`conn-${run}`)
  await page
    .getByRole('button', { name: /Create/ })
    .last()
    .click()
  await expect(page.getByText('Save the private key now')).toBeVisible()

  await launch(page, `with-key-${run}`, `conn-${run}`)
  await page.getByRole('link', { name: 'Connect' }).click()
  await expect(page).toHaveURL(/tab=connect/)
  await expect(page.getByText(`chmod 400 "conn-${run}.pem"`)).toBeVisible()
  await expect(page.getByText(new RegExp(`ssh -i "conn-${run}\\.pem" debian@\\d+\\.\\d+\\.\\d+\\.\\d+`))).toBeVisible()
  await expect(page.getByText(`conn-${run}`, { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText('stopped', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('The instance is stopped. You can connect once it is running.')).toBeVisible()

  await launch(page, `no-key-${run}`)
  await page.getByRole('link', { name: 'Connect' }).click()
  await expect(page.getByText(/launched without a key pair/)).toBeVisible()
})
