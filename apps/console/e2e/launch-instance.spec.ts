import { expect, test } from '@playwright/test'

// The launch wizard against the mock layer, from the list to the new instance running.
test('launch an instance through every step, then stop it', async ({ page }) => {
  await page.goto('/instances')
  await page.getByRole('link', { name: 'Launch instance' }).first().click()

  // Next checks the step's own fields.
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Use lowercase letters')).toBeVisible()
  await page.getByLabel('Name').fill('web-3')
  await page.getByLabel('ubuntu-24.04').check()
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByLabel('t-medium').check()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Key pair').selectOption('laptop')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('VPC').selectOption('vpc-default')
  await page.getByLabel('Subnet').selectOption('subnet-b')
  await page.getByRole('button', { name: 'Next' }).click()
  // The disk follows the type's size.
  await expect(page.getByLabel('Root disk size (GB)')).toHaveValue('40')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()

  const review = page.locator('dl')
  for (const text of ['web-3', 'ubuntu-24.04', 't-medium', 'laptop', 'subnet-b', '40 GB']) await expect(review).toContainText(text)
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
  await expect(page.getByRole('row', { name: /web-1/ })).toContainText('terminating')
})
