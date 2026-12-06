import { eq } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { keyPairsFeature } from '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const base = `http://localhost/v1/projects/${project!.id}/key-pairs`
const call = (method: string, path = '', body?: unknown) =>
  keyPairsFeature.handle(
    new Request(base + path, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

test('generates a pair and shows the private key only once', async () => {
  const res = await call('POST', '', { name: 'deploy' })
  expect(res.status).toBe(201)
  const created = await res.json()
  expect(created).toMatchObject({ name: 'deploy', type: 'ssh-ed25519', privateKey: expect.stringContaining('OPENSSH PRIVATE KEY') })
  const got = await (await call('GET', `/${created.id}`)).json()
  expect(got).not.toHaveProperty('privateKey')
  expect(got.fingerprint).toBe(created.fingerprint)
})

test('imports a public key, and refuses a bad key and a name in use', async () => {
  const publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIN4v0+U2BcZDn8NXRm15BMV1B6/++insHvnPbJGXj0oX user@host'
  const res = await call('POST', '', { name: 'laptop', publicKey })
  expect(res.status).toBe(201)
  expect(await res.json()).not.toHaveProperty('privateKey')
  expect((await call('POST', '', { name: 'laptop', publicKey })).status).toBe(409)
  expect((await call('POST', '', { name: 'other', publicKey: 'not a key' })).status).toBe(400)
  expect((await (await call('GET')).json()).map((k: { name: string }) => k.name)).toEqual(['deploy', 'laptop'])
})

test('deletes a key pair and logs every change', async () => {
  const [key] = await (await call('GET')).json()
  expect((await call('DELETE', `/${key.id}`)).status).toBe(204)
  expect((await call('DELETE', `/${key.id}`)).status).toBe(404)
  const actions = await db.select({ action: activity.action, actor: activity.actor }).from(activity).where(eq(activity.resourceType, 'key-pair'))
  expect(actions).toEqual([
    { action: 'key-pair.create', actor: 'admin' },
    { action: 'key-pair.import', actor: 'admin' },
    { action: 'key-pair.delete', actor: 'admin' },
  ])
})

test('answers 403 for a project the caller has no role on (or that does not exist), and 401 without a token', async () => {
  const res = await keyPairsFeature.handle(
    new Request('http://localhost/v1/projects/prj-none/key-pairs', { headers: { authorization: 'Bearer test-admin-token' } }),
  )
  expect(res.status).toBe(403)
  expect((await keyPairsFeature.handle(new Request(base))).status).toBe(401)
})
