import { Elysia } from 'elysia'
import { eq } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { createUser, iam, projectMembers } from '@cloudhatch/feature-iam'
import { putSecret, secretValue, secretsFeature, secretsProjectHooks } from '..'
import { secretVersions } from '../db/secrets.schema'

const app = new Elysia().use(guard).use(iam).use(secretsFeature)
const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()

const call = async (method: string, path: string, body?: unknown, token = 'test-admin-token') => {
  const res = await app.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/secrets${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  )
  return { status: res.status, body: await res.json().catch(() => null) }
}

/** A user with `role` on the project, and an API token for them. */
async function member(role: 'viewer' | 'editor') {
  const username = `${role}-user`
  const password = 'correct horse battery'
  const user = (await createUser({ username, password }))!
  await db.insert(projectMembers).values({ projectId: project!.id, userId: user.id, role })
  const signIn = await app.handle(
    new Request('http://localhost/v1/iam/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  )
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!
  const made = await app.handle(
    new Request('http://localhost/v1/iam/tokens', {
      method: 'POST',
      headers: { cookie, origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'test' }),
    }),
  )
  return (await made.json()).token as string
}

test('creates a secret, adds versions, and reads the newest or a given one', async () => {
  const created = await call('POST', '', { name: 'stripe/key', description: 'Live key', value: 'sk_one' })
  expect(created.status).toBe(201)
  expect(created.body).toMatchObject({ name: 'stripe/key', latestVersion: 1 })
  expect(created.body.value).toBeUndefined()
  expect((await call('POST', '', { name: 'stripe/key', value: 'x' })).status).toBe(409)

  expect((await call('POST', `/${created.body.id}/versions`, { value: 'sk_two' })).body.latestVersion).toBe(2)
  expect((await call('GET', `/${created.body.id}/value`)).body).toEqual({ version: 2, value: 'sk_two' })
  expect((await call('GET', `/${created.body.id}/value?version=1`)).body).toEqual({ version: 1, value: 'sk_one' })
  expect((await call('GET', `/${created.body.id}`)).body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1])
})

test('values are sealed at rest, and reads are logged without them', async () => {
  const [secret] = (await call('GET', '')).body
  const stored = JSON.stringify(await db.select().from(secretVersions))
  expect(stored).not.toContain('sk_one')
  const log = await db.select().from(activity).where(eq(activity.resourceId, secret.id))
  expect(log.map((a) => a.action)).toEqual(['secret.create', 'secret.version.create', 'secret.read', 'secret.read'])
  expect(JSON.stringify(log)).not.toContain('sk_')
})

test('a viewer sees the secret but not its value; an editor reads it', async () => {
  const [secret] = (await call('GET', '')).body
  const viewer = await member('viewer')
  expect((await call('GET', '', undefined, viewer)).body).toHaveLength(1)
  expect((await call('GET', `/${secret.id}/value`, undefined, viewer)).status).toBe(403)
  expect((await call('GET', `/${secret.id}/value`, undefined, await member('editor'))).body.value).toBe('sk_two')
})

test('other features keep their secrets by name', async () => {
  await putSecret(project!.id, 'managed-services/ms-1/admin', 'pw1')
  await putSecret(project!.id, 'managed-services/ms-1/admin', 'pw2')
  expect(await secretValue(project!.id, 'managed-services/ms-1/admin')).toBe('pw2')
  expect(await secretValue(project!.id, 'missing')).toBeUndefined()
})

test('deletes a secret with its versions', async () => {
  const [secret] = (await call('GET', '')).body
  expect((await call('DELETE', `/${secret.id}`)).status).toBe(204)
  expect((await call('GET', `/${secret.id}`)).status).toBe(404)
})

test("a deleted project's secrets go with it", async () => {
  await putSecret(project!.id, 'gone/soon', 'x')
  await secretsProjectHooks.onProjectDelete!(project!.id)
  await secretsProjectHooks.onProjectDelete!(project!.id)
  expect((await call('GET', '')).body).toEqual([])
  expect(await db.select().from(secretVersions)).toEqual([])
})
