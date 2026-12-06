import { expect, test } from '@playwright/test'

// A DNS zone in the console against a running cloudhatch (src/live-stack.ts): create, list, open, delete.
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

test('create a DNS zone, open it, delete it', async ({ page }) => {
  const name = `live-${Date.now() % 100000}.example.org`
  await page.goto('/dns-zones')
  await page
    .getByRole('link', { name: /Create/ })
    .first()
    .click()
  await page.getByLabel('Domain').fill(name)
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Create/ }).click()
  await page.getByRole('link', { name }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).first().click()
  await page.getByRole('dialog').getByRole('textbox').fill(name)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Delete/ })
    .click()
  await expect(page).toHaveURL(/\/dns-zones$/)
  // A job removes it; the list shows it as deleting until then.
  await expect(async () => {
    await page.reload()
    await expect(page.getByRole('link', { name })).toHaveCount(0, { timeout: 1000 })
  }).toPass({ timeout: 30_000 })
})
