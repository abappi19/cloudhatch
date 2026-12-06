import { afterEach, expect, test, vi } from 'vitest'
import { STEP_MS, totpCode } from '../utils/totp.util'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { call, signedIn } from './fixtures'

afterEach(() => vi.useRealTimers())

test('a cluster admin adds, lists and removes users, and the activity log has no secrets', async () => {
  const created = await call('POST', '/v1/iam/users', { body: { username: 'alice', password: 'a long enough password' } })
  expect(created.status).toBe(201)
  expect(created.body).toMatchObject({ username: 'alice', admin: false })
  expect(created.body.passwordHash).toBeUndefined()
  expect((await call('POST', '/v1/iam/users', { body: { username: 'alice', password: 'a long enough password' } })).status).toBe(409)
  expect((await call('POST', '/v1/iam/users', { body: { username: 'bob', password: 'short' } })).status).toBe(422)
  expect((await call('GET', '/v1/iam/users')).body.map((u: { username: string }) => u.username)).toContain('alice')

  expect((await call('DELETE', `/v1/iam/users/${created.body.id}`)).status).toBe(200)
  expect((await call('GET', `/v1/iam/users/${created.body.id}`)).status).toBe(404)
  const log = await db.select().from(activity).where(eq(activity.resourceId, created.body.id))
  expect(log.map((row) => row.action)).toEqual(['user.create', 'user.delete'])
  expect(JSON.stringify(log)).not.toMatch(/password/)
})

test('a user who is not an admin sees only themselves and changes no users', async () => {
  const { user, cookie } = await signedIn()
  const other = await signedIn()
  const as = { token: null, cookie }
  expect((await call('GET', '/v1/iam/users', as)).status).toBe(403)
  expect((await call('POST', '/v1/iam/users', { ...as, body: { username: 'mallory', password: 'a long enough password' } })).status).toBe(403)
  expect((await call('GET', `/v1/iam/users/${user.id}`, as)).status).toBe(200)
  expect((await call('GET', `/v1/iam/users/${other.user.id}`, as)).status).toBe(403)
  expect((await call('DELETE', `/v1/iam/users/${other.user.id}`, as)).status).toBe(403)
})

test('an admin user can manage users but not remove themselves', async () => {
  const { user, cookie } = await signedIn(true)
  expect((await call('GET', '/v1/iam/users', { token: null, cookie })).status).toBe(200)
  expect((await call('DELETE', `/v1/iam/users/${user.id}`, { token: null, cookie })).status).toBe(409)
})

test('a cluster admin without TOTP works during the grace period, then only sets TOTP up', async () => {
  const { cookie } = await signedIn(true)
  // An API token, which outlives the 12-hour session across the jump in time below.
  const as = { token: (await call('POST', '/v1/iam/tokens', { token: null, cookie, body: { name: 'admin' } })).body.token as string }
  const me = await call('GET', '/v1/iam/me', as)
  expect(new Date(me.body.totpRequiredBy).getTime()).toBeGreaterThan(Date.now())
  expect((await call('GET', '/v1/iam/users', as)).status).toBe(200)

  vi.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000)
  const blocked = await call('GET', '/v1/iam/users', as)
  expect(blocked.status).toBe(403)
  expect(blocked.body.totp).toBe(true)
  expect((await call('GET', '/v1/iam/me', as)).status).toBe(200)
  const { body } = await call('POST', '/v1/iam/totp', as)
  const code = totpCode(body.secret, Math.floor(Date.now() / STEP_MS))
  expect((await call('POST', '/v1/iam/totp/confirm', { ...as, body: { code } })).status).toBe(200)
  expect((await call('GET', '/v1/iam/users', as)).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', as)).body.totpRequiredBy).toBeNull()
})

test('a user who is not an admin never needs TOTP', async () => {
  const { cookie } = await signedIn()
  const { token } = (await call('POST', '/v1/iam/tokens', { token: null, cookie, body: { name: 'user' } })).body
  vi.setSystemTime(Date.now() + 30 * 24 * 60 * 60 * 1000)
  expect((await call('GET', '/v1/iam/tokens', { token })).status).toBe(200)
})
