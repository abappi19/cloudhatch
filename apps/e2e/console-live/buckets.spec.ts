import { expect, test } from '@playwright/test'

// The bucket flow against a running cloudhatch with its object store: create a bucket, upload a file in its
// Objects tab, download it through a presigned link, delete it, then delete the bucket.
const next = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Next' }).click()

// The object store is SeaweedFS, which a fake-Incus stack doesn't start; run it and point CLOUDHATCH_S3_URL at it.
test.beforeAll(async () => {
  const reachable = await fetch(process.env.CLOUDHATCH_S3_URL ?? 'http://127.0.0.1:8333').then(
    () => true,
    () => false,
  )
  test.skip(!reachable, 'SeaweedFS is not running (S3 at CLOUDHATCH_S3_URL or 127.0.0.1:8333), so the bucket flow cannot run')
})

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.CLOUDHATCH_USER ?? 'admin')
  await page.getByLabel('Password').fill(process.env.CLOUDHATCH_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Services', { exact: true })).toBeVisible() // signed in
})

test('create a bucket, upload, download through a presigned link, delete', async ({ page }) => {
  const name = `live-${Date.now()}`
  await page.goto('/buckets')
  await page.getByRole('link', { name: 'Create bucket' }).first().click()
  await page.getByLabel('Bucket name').fill(name)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create bucket' }).click()
  await page.getByRole('link', { name }).click()

  // The bucket is made by a job; the page shows it once it is there.
  await expect(async () => {
    await page.reload()
    await page.getByRole('tab', { name: 'Objects' }).click()
    await expect(page.getByText('No objects here')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 30_000 })

  await page.getByLabel('Upload files').setInputFiles({ name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.from('hello from the console') })
  const row = page.getByRole('row', { name: /hello\.txt/ })
  await expect(row).toBeVisible()

  const popup = page.waitForEvent('popup')
  await row.getByRole('button', { name: 'Download' }).click()
  const opened = await popup
  await expect(opened.locator('body')).toContainText('hello from the console')
  await opened.close()

  page.once('dialog', (dialog) => dialog.accept())
  await row.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No objects here')).toBeVisible()

  await page.getByRole('button', { name: 'Delete' }).first().click()
  await page.getByRole('dialog').getByRole('textbox').fill(name) // confirmed by typing its name
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Delete/ })
    .click()
  await expect(page).toHaveURL(/\/buckets$/)
})

test("give an access key access in the bucket's Access tab, and an S3 client's object shows in Objects", async ({ page }) => {
  const { PutObjectCommand, S3Client } = await import('@aws-sdk/client-s3')
  const origin = new URL(process.env.CLOUDHATCH_URL!).origin
  const key = await (await page.request.post('/v1/iam/access-keys', { data: { name: `live-${Date.now()}` }, headers: { origin } })).json()
  const name = `live-${Date.now()}`
  await page.goto('/buckets')
  await page.getByRole('link', { name: 'Create bucket' }).first().click()
  await page.getByLabel('Bucket name').fill(name)
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Create bucket' }).click()
  await page.getByRole('link', { name }).click()
  await expect(async () => {
    await page.reload()
    await page.getByRole('tab', { name: 'Access' }).click()
    await expect(page.getByText('No access key can reach this bucket yet.')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 30_000 })

  await page.getByLabel('Access key ID').fill(key.id)
  await page.getByRole('button', { name: 'Give access' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: key.id })).toContainText('read and write')

  const s3 = new S3Client({
    region: 'us-east-1',
    endpoint: process.env.CLOUDHATCH_S3_URL ?? 'http://127.0.0.1:8333',
    forcePathStyle: true,
    credentials: { accessKeyId: key.id, secretAccessKey: key.secret },
  })
  await expect(async () => {
    await s3.send(new PutObjectCommand({ Bucket: name, Key: 'from-sdk.txt', Body: 'hi' }))
  }).toPass({ timeout: 15_000 })
  await page.getByRole('tab', { name: 'Objects' }).click()
  await expect(page.getByRole('row', { name: /from-sdk\.txt/ })).toBeVisible()
})
