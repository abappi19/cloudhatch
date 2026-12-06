import { expect, test } from '@playwright/test'

// A static website in the console against a running cloudhatch (src/live-stack.ts): make a public bucket, create
// a site on it, open it, delete it. The bucket needs the object store, as in buckets.spec.ts.
const next = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Next' }).click()

test.beforeAll(async () => {
  const reachable = await fetch(process.env.CLOUDHATCH_S3_URL ?? 'http://127.0.0.1:8333').then(
    () => true,
    () => false,
  )
  test.skip(!reachable, 'SeaweedFS is not running (S3 at CLOUDHATCH_S3_URL or 127.0.0.1:8333), so a site has no bucket to serve')
})

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
})

test('create a site on a public bucket, open it, delete it', async ({ page }) => {
  const run = Date.now() % 100000
  const bucket = `site-${run}`
  const hostname = `live-${run}.example.org`
  await page.goto('/buckets/new')
  await page.getByLabel('Bucket name').fill(bucket)
  await next(page)
  await page.getByLabel('Anyone can read objects without a key').check()
  await next(page)
  await page.getByRole('button', { name: 'Create bucket' }).click()
  await expect(page.getByRole('link', { name: bucket })).toBeVisible()

  await page.goto('/sites/new')
  await page.getByLabel('Hostname').fill(hostname)
  await page.getByLabel('Bucket').selectOption({ label: bucket })
  await next(page)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: /^Create/ }).click()
  await page.getByRole('link', { name: hostname }).click()
  await expect(page.getByRole('heading', { name: hostname })).toBeVisible()
  await page.getByRole('tab', { name: 'Hostname' }).click()
  await expect(page.getByText(/Something went wrong|not found/i)).toHaveCount(0)

  await page.getByRole('button', { name: 'Delete' }).first().click()
  await page.getByRole('dialog').getByRole('textbox').fill(hostname)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Delete/ })
    .click()
  await expect(page).toHaveURL(/\/sites$/)
})
