import { type Browser, expect, type Page, test } from '@playwright/test'

// Identity in the console against a running cloudhatch (src/live-stack.ts): a user added as viewer can
// read but not change, then as editor can; a service account's token and access keys; and a quota that
// stops the next launch.
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
const run = Date.now() % 100000
const user = { username: `dev${run}`, password: 'a-long-enough-password-too' }

async function signIn(page: Page, username: string, password: string) {
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Username')).toHaveCount(0)
}
const asAdmin = (page: Page) => signIn(page, process.env.CLOUDHATCH_USER ?? 'admin', process.env.CLOUDHATCH_PASSWORD!)
const asUser = async (browser: Browser) => {
  const page = await (await browser.newContext()).newPage()
  await signIn(page, user.username, user.password)
  return page
}
async function tryVpc(page: Page, name: string) {
  await page.goto('/vpcs/new')
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Address range (CIDR)').fill('10.77.0.0/16')
  await next(page)
  await page.getByRole('button', { name: 'Create VPC' }).click()
}

test('a viewer reads but may not change; as an editor they may', async ({ page, browser }) => {
  await asAdmin(page)
  await page.goto('/users/new')
  await page.getByLabel('Username').fill(user.username)
  await page.getByLabel('First password').fill(user.password)
  await next(page)
  await page
    .getByRole('button', { name: /Create/ })
    .last()
    .click()
  await page.goto('/members')
  // ponytail: the Members page sometimes comes up without the newest user until it loads again; find out why.
  await expect(async () => {
    await page.reload()
    await expect(page.getByRole('option', { name: user.username })).toBeAttached({ timeout: 3000 })
  }).toPass({ timeout: 20_000 })
  await page.getByLabel('User').selectOption({ label: user.username })
  await page.getByLabel('Role', { exact: true }).selectOption('viewer')
  await page.getByRole('button', { name: /Add/ }).click()
  await expect(page.getByLabel(`Role of ${user.username}`)).toHaveValue('viewer')

  const dev = await asUser(browser)
  await dev.goto('/vpcs')
  await expect(dev.getByRole('heading', { name: /VPCs/ })).toBeVisible()
  await tryVpc(dev, `viewer-${run}`)
  await expect(dev.getByText("Your role on this project doesn't allow")).toBeVisible()

  await page.getByLabel(`Role of ${user.username}`).selectOption('editor')
  await expect(page.getByText(`${user.username} is now editor.`)).toBeVisible()
  await tryVpc(dev, `editor-${run}`)
  await expect(dev.getByRole('row', { name: new RegExp(`editor-${run}`) })).toBeVisible()
})

test('a service account with an API token and an access key, which is then revoked', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/members')
  await page.getByLabel('Service account name').fill(`ci-${run}`)
  await page.getByRole('button', { name: 'Create service account' }).click()
  const account = page.getByRole('region', { name: new RegExp(`Service account .*ci-${run}`) })
  await account.getByRole('button', { name: 'New API token' }).click()
  await expect(account.getByText('API token (shown once)')).toBeVisible()
  await account.getByRole('button', { name: 'New access key' }).click()
  await expect(account.getByText('AWS CLI profile, for ~/.aws/config')).toBeVisible()
  const revoke = account.getByRole('button', { name: /^Revoke CHAK/ })
  await expect(revoke).toHaveCount(1)
  await revoke.click()
  await expect(revoke).toHaveCount(0)
})

test('an instances quota refuses the launch past it', async ({ page }) => {
  test.setTimeout(90_000)
  await asAdmin(page)
  await page.goto('/members')
  const used = Number(
    (
      await page
        .getByRole('row', { name: /^instances \d/ })
        .getByText(/used/)
        .innerText()
    ).split(' ')[0],
  )
  await page.getByLabel('instances limit', { exact: true }).fill(String(used + 1))
  await page.getByRole('button', { name: 'Save the instances limit' }).click()
  await expect(page.getByText('The instances quota is saved.')).toBeVisible()

  const launch = async (name: string) => {
    await page.goto('/instances')
    await page.getByRole('link', { name: 'Launch instance' }).first().click()
    await page.getByLabel('Name').fill(name)
    await page.getByLabel('Debian 12').check()
    for (let i = 0; i < 6; i++) await next(page)
    await page.getByRole('button', { name: 'Launch instance' }).click()
  }
  await launch(`q1-${run}`)
  await expect(page.getByRole('heading', { name: `q1-${run}` })).toBeVisible()
  await launch(`q2-${run}`)
  await expect(page.getByText('The project’s instances quota is used up')).toBeVisible()

  await page.goto('/members')
  await page.getByLabel('instances limit', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Save the instances limit' }).click()
})
