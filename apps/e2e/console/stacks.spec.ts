import { expect, test } from '@playwright/test'

// Stacks against the mock layer: write a template, plan it, apply it, then the stack's tabs.

test('a stack: plan shows the change set, apply makes it', async ({ page }) => {
  await page.goto('/stacks/new')
  await page.getByLabel('Stack name').fill('net')
  await page.getByLabel('Filter resource types').fill('sub')
  await page.getByText('subnet', { exact: true }).click()
  await expect(page.getByText('An address range in a VPC')).toBeVisible()
  await page.getByRole('button', { name: 'Plan' }).click()
  const changes = page.getByRole('region').filter({ hasText: 'Change set' })
  await expect(page.getByRole('row', { name: /create network vpc/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /create web-subnet subnet/ })).toBeVisible()
  // An edit clears the plan, so Apply always matches what's on screen.
  await page.getByLabel('Template').press('End')
  await page.getByLabel('Template').type('\n')
  await expect(changes).toHaveCount(0)
  await page.getByRole('button', { name: 'Plan' }).click()
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByRole('link', { name: 'net', exact: true })).toBeVisible()
})

test("a stack's resources, outputs, template and drift", async ({ page }) => {
  await page.goto('/stacks')
  await page.getByRole('link', { name: 'app' }).click()
  await page.getByRole('tab', { name: 'Resources' }).click()
  await expect(page.getByRole('cell', { name: 'vpc-0a1b2c' })).toBeVisible()
  await page.getByRole('tab', { name: 'Outputs' }).click()
  await expect(page.getByText('subnet-0a1b2c')).toBeVisible()
  await page.getByRole('tab', { name: 'Template' }).click()
  await page.getByRole('button', { name: 'Plan' }).click()
  await expect(page.getByText('Change set: nothing to change')).toBeVisible()
  await page.getByRole('tab', { name: 'Drift' }).click()
  await expect(page.getByRole('row', { name: /network vpc/ })).toContainText('ok')
})
