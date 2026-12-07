import { expect, test } from '@playwright/test'

// The launch wizard against the mock layer, from the list to the new instance running.
test('launch an instance through every step, then stop it', async ({ page }) => {
  await page.goto('/instances')
  await page.getByRole('link', { name: 'Launch instance' }).first().click()

  // Next checks the step's own fields.
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Use lowercase letters')).toBeVisible()
  await page.getByLabel('Name').fill('web-3')
  await page.getByLabel('Ubuntu 24.04 LTS').check()
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByLabel('t2.medium').check()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Key pair').selectOption('laptop')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByText('Advanced: use your own').click()
  await page.getByLabel('VPC').selectOption({ label: 'main (10.0.0.0/16)' })
  await page.getByLabel('Subnet').selectOption({ label: 'main-b (10.0.2.0/24)' })
  await page.getByRole('button', { name: 'Next' }).click()
  // The root disk is the type's.
  await expect(page.getByText('40 GB, the size of the t2.medium type')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()

  const review = page.locator('dl')
  for (const text of ['web-3', 'Ubuntu 24.04 LTS', 't2.medium', 'laptop', 'main-b', '40 GB']) await expect(review).toContainText(text)
  await page.getByRole('button', { name: 'Launch instance' }).click()

  await expect(page.getByRole('heading', { name: 'web-3' })).toBeVisible()
  await expect(page.getByText('running', { exact: true }).first()).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByText('stopped', { exact: true }).first()).toBeVisible({ timeout: 10_000 })

  await page.getByRole('tab', { name: 'Activity' }).click()
  await expect(page.getByRole('row', { name: /instance\.create\.done/ })).toBeVisible()
})

test('terminating asks for the name first', async ({ page }) => {
  await page.goto('/instances')
  await page
    .getByLabel(/^Choose i-/)
    .first()
    .check()
  await page.getByRole('button', { name: 'Terminate' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Terminate' })).toBeDisabled()
  await dialog.getByRole('textbox').fill('web-1')
  await dialog.getByRole('button', { name: 'Terminate' }).click()
  await expect(page.getByRole('row', { name: /web-1/ })).toContainText('shutting down')
})
