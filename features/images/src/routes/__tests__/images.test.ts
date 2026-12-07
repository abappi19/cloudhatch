import { eq } from 'drizzle-orm'
import { afterAll, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { createImage, imageJobs, imageSource, imagesFeature } from '../..'

// Every node's Incus is the fake.
const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-images-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async () => {
  const { incus } = await import('@cloudhatch/incus')
  return { incusFor: (project: string) => incus({ socket, project }), removalChecks: [] }
})
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const [node] = await db
  .insert(nodes)
  .values({ name: 'node-1', roles: ['compute'], status: 'ready' })
  .returning()
const call = (method: string, path = '') =>
  imagesFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/images${path}`, { method, headers: { authorization: 'Bearer test-admin-token' } }),
  )
const runJobs = async () => {
  while (await runOne(imageJobs, 'test'));
}

test('lists the public images and launches them from the image server', async () => {
  const list = await (await call('GET')).json()
  expect(list).toContainEqual({ id: 'debian-12', name: 'Debian 12', os: 'debian', family: 'debian', loginUser: 'debian', public: true, status: 'available' })
  expect((await imageSource(project!.id, 'debian-12'))?.source).toEqual({
    type: 'image',
    alias: 'debian/12/cloud',
    server: 'https://images.linuxcontainers.org',
    protocol: 'simplestreams',
  })
  expect((await call('DELETE', '/debian-12')).status).toBe(400)
  expect((await call('GET', '/img-none')).status).toBe(404)
})

test('makes an image from a stopped instance, launches from it, and deletes it', async () => {
  const client = incus({ socket, project: project!.id })
  await client.operations.wait((await client.instances.create({ name: 'i-source', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  const image = await createImage(project!.id, { name: 'golden', instance: { id: 'i-source', nodeId: node!.id, vm: false }, actor: 'admin' })
  expect(image.status).toBe('pending')
  expect(await imageSource(project!.id, image.id)).toBeUndefined()

  await runJobs()
  const made = await (await call('GET', `/${image.id}`)).json()
  expect(made).toMatchObject({ name: 'golden', status: 'available', arch: 'x86_64', vm: false, public: false })
  expect(fake.images.has(made.fingerprint)).toBe(true)
  expect(await imageSource(project!.id, image.id)).toEqual({
    source: { type: 'image', fingerprint: made.fingerprint },
    arch: 'x86_64',
    vm: false,
  })

  expect((await call('DELETE', `/${image.id}`)).status).toBe(202)
  await runJobs()
  expect(fake.images.size).toBe(0)
  expect((await call('GET', `/${image.id}`)).status).toBe(404)
  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceId, image.id))
  expect(actions.map((a) => a.action)).toEqual(['image.create.done', 'image.delete.done'])
})

test('marks the image failed when its instance is running', async () => {
  const client = incus({ socket, project: project!.id })
  await client.operations.wait(
    (await client.instances.create({ name: 'i-running', type: 'container', source: { type: 'image', alias: 'debian/12' }, start: true })).id,
  )
  const image = await createImage(project!.id, { name: 'hot', instance: { id: 'i-running', nodeId: node!.id, vm: false }, actor: 'admin' })
  vi.useFakeTimers({ toFake: ['Date'] })
  for (let i = 0; i < 6; i++) {
    await runJobs()
    vi.setSystemTime(Date.now() + 600_000) // past each retry's backoff
  }
  vi.useRealTimers()
  expect(await (await call('GET', `/${image.id}`)).json()).toMatchObject({ status: 'failed' })
})
