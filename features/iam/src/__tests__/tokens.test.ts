import { afterEach, expect, test, vi } from 'vitest'
import { call, signedIn } from './fixtures'

afterEach(() => vi.useRealTimers())

test('an API token is shown once, signs in until revoked, and only its owner can revoke it', async () => {
  const { user, cookie } = await signedIn()
  const made = await call('POST', '/v1/iam/tokens', { token: null, cookie, body: { name: 'ci' } })
  expect(made.status).toBe(201)
  expect(made.body.token).toMatch(/^cht_/)
  const listed = await call('GET', '/v1/iam/tokens', { token: null, cookie })
  expect(listed.body).toHaveLength(1)
  expect(JSON.stringify(listed.body)).not.toContain(made.body.token)

  expect((await call('GET', '/v1/iam/me', { token: made.body.token })).body.principal).toMatchObject({ id: user.id, via: 'token' })
  const other = await signedIn()
  expect((await call('DELETE', `/v1/iam/tokens/${made.body.id}`, { token: null, cookie: other.cookie })).status).toBe(404)
  expect((await call('DELETE', `/v1/iam/tokens/${made.body.id}`, { token: null, cookie })).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: made.body.token })).status).toBe(401)
})

test('an API token stops working when it expires, and a session cookie is not a bearer token', async () => {
  const { cookie } = await signedIn()
  const made = await call('POST', '/v1/iam/tokens', { token: null, cookie, body: { name: 'short', expiresInDays: 1 } })
  expect((await call('GET', '/v1/iam/me', { token: made.body.token })).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: `cht_${cookie}` })).status).toBe(401)
  vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000)
  expect((await call('GET', '/v1/iam/me', { token: made.body.token })).status).toBe(401)
})

test('the admin token has no tokens or access keys of its own', async () => {
  expect((await call('POST', '/v1/iam/tokens', { body: { name: 'x' } })).status).toBe(403)
  expect((await call('POST', '/v1/iam/access-keys', { body: {} })).status).toBe(403)
})
