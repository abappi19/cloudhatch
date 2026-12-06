import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { call, signedIn } from './fixtures'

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
