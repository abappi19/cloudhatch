import { afterAll, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { volumeJobs, volumes, volumesFeature } from '@cloudhatch/feature-volumes'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { snapshotJobs, snapshotsFeature } from '..'

const socket = join(tmpdir(), `cloudhatch-snapshots-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })
const jobs = { ...volumeJobs(() => client), ...snapshotJobs(() => client) }
const runJobs = async () => {
  while (await runOne(jobs, 'test'));
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const call = async (app: { handle(r: Request): Promise<Response> }, method: string, path: string, body?: unknown) => {
  const res = await app.handle(
    new Request(`http://localhost/v1/projects/${project!.id}${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

await db.insert(nodes).values({ name: 'a', roles: ['compute'], status: 'ready', kvm: true, cpus: 4, memoryMb: 8192 })
const volume = (await call(volumesFeature, 'POST', '/volumes', { name: 'data', sizeGib: 10 })).body
await runJobs()

test('takes a snapshot, then restores the grown volume to it', async () => {
  const taken = await call(snapshotsFeature, 'POST', '/snapshots', { volumeId: volume.id, name: 'before' })
  expect(taken).toMatchObject({ status: 202, body: { name: 'before', sizeGib: 10, status: 'creating' } })
  await runJobs()
  expect((await client.storage('default').volumes.snapshots(volume.id).list()).map((s) => s.name)).toEqual([taken.body.id])
  expect((await call(snapshotsFeature, 'POST', '/snapshots', { volumeId: volume.id, name: 'before' })).status).toBe(409)

  await call(volumesFeature, 'PATCH', `/volumes/${volume.id}`, { sizeGib: 30 })
  await runJobs()
  expect(await call(snapshotsFeature, 'POST', `/snapshots/${taken.body.id}/restore`)).toMatchObject({ status: 202, body: { status: 'restoring' } })
  await runJobs()
  expect((await call(volumesFeature, 'GET', `/volumes/${volume.id}`)).body).toMatchObject({ status: 'available', sizeGib: 10 })
  expect((await client.storage('default').volumes.get(volume.id)).config.size).toBe('10GiB')
  expect((await call(snapshotsFeature, 'GET', `/snapshots?volumeId=${volume.id}`)).body.map((s: { status: string }) => s.status)).toEqual(['available'])
})

test('refuses to restore onto an attached volume, and deletes a snapshot', async () => {
  const [snapshot] = (await call(snapshotsFeature, 'GET', '/snapshots')).body
  await db.update(volumes).set({ status: 'in-use', instanceId: 'vm-1' }).where(eq(volumes.id, volume.id))
  expect((await call(snapshotsFeature, 'POST', `/snapshots/${snapshot.id}/restore`)).status).toBe(409)
  await db.update(volumes).set({ status: 'available', instanceId: null }).where(eq(volumes.id, volume.id))

  expect((await call(snapshotsFeature, 'DELETE', `/snapshots/${snapshot.id}`)).status).toBe(202)
  await runJobs()
  expect((await call(snapshotsFeature, 'GET', `/snapshots/${snapshot.id}`)).status).toBe(404)
  expect(await client.storage('default').volumes.snapshots(volume.id).list()).toEqual([])
  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceType, 'snapshot'))
  expect(actions.map((a) => a.action)).toEqual(['snapshot.create.done', 'snapshot.restore.done', 'snapshot.delete.done'])
})

test("a deleted volume's snapshots are gone with it", async () => {
  await call(snapshotsFeature, 'POST', '/snapshots', { volumeId: volume.id, name: 'last' })
  await runJobs()
  await call(volumesFeature, 'DELETE', `/volumes/${volume.id}`)
  await runJobs()
  expect((await call(snapshotsFeature, 'GET', '/snapshots')).body).toEqual([])
})
