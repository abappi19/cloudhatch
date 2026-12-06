import { expect, test } from '@playwright/test'

// The shell against the mock layer: services menu, service search, project switcher, theme, breadcrumbs.

test('the services menu lists every category and opens a service', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Console home' })).toBeVisible()
  await page.getByLabel('Services', { exact: true }).click()
  const menu = page.getByRole('navigation', { name: 'Services' })
  for (const category of ['Compute', 'Storage', 'Networking', 'Databases', 'Analytics', 'Monitoring', 'Identity'])
    await expect(menu.getByRole('heading', { name: category })).toBeVisible()
  await menu.getByRole('link', { name: /Buckets/ }).click()
  await expect(page.getByRole('heading', { name: /Buckets/ })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Breadcrumbs' })).toContainText('Buckets')
  await expect(page.getByRole('row', { name: /assets/ })).toBeVisible()
})

test('Ctrl+K opens the service search and Enter goes to the match', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Console home' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Service name').fill('secur')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/security-groups$/)
  // The home page now lists it under recently used.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Recently used' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Security groups/ })).toBeVisible()
})

test('switching project shows that project, and the theme can be set to dark', async ({ page }) => {
  await page.goto('/instances')
  await expect(page.getByRole('row', { name: /web-1/ })).toBeVisible()
  await page.getByLabel('Project').click()
  await page.getByRole('button', { name: /staging/ }).click()
  await expect(page.getByText('No instances in this project')).toBeVisible()

  await page.getByLabel('Account').click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('a fresh install goes to setup, then to the console', async ({ page }) => {
  await page.goto('/?fresh')
  await expect(page).toHaveURL(/\/setup$/)
  await page.getByLabel('Setup token').fill('setup-token')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Password', { exact: true }).fill('a-long-password')
  await page.getByLabel('Password again').fill('a-long-password')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Cluster name').fill('home-lab')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Finish setup' }).click()
  await expect(page.getByRole('heading', { name: 'Console home' })).toBeVisible()
})
