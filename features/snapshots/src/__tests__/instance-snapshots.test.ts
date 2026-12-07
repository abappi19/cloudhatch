import { afterAll, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { instances } from '@cloudhatch/feature-instances'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { instanceSnapshotJobs, snapshotsFeature } from '..'

const socket = join(tmpdir(), `cloudhatch-instance-snapshots-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })
const jobs = instanceSnapshotJobs(() => client)
const runJobs = async () => {
  while (await runOne(jobs, 'test'));
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const [node] = await db
  .insert(nodes)
  .values({ name: 'a', roles: ['compute'], status: 'ready', kvm: true, cpus: 4, memoryMb: 8192 })
  .returning()
const vm = { projectId: project!.id, kind: 'vm' as const, instanceType: 't2.small', imageId: 'debian-12', nodeId: node!.id }
await db.insert(instances).values({ id: 'vm-1', name: 'vm-1', state: 'running', ...vm })
await client.operations.wait(
  (await client.instances.create({ name: 'vm-1', type: 'virtual-machine', source: { type: 'image', alias: 'debian/12' }, config: { 'limits.cpu': '1' } })).id,
)

const call = async (method: string, path = '', body?: unknown) => {
  const res = await snapshotsFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/instance-snapshots${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

test('takes a snapshot of a running instance, and restores it only once the instance is stopped', async () => {
  const taken = await call('POST', '', { instanceId: 'vm-1', name: 'before' })
  expect(taken).toMatchObject({ status: 202, body: { instanceId: 'vm-1', status: 'creating' } })
  await runJobs()
  expect((await client.instances.snapshots('vm-1').list()).map((s) => s.name)).toEqual([taken.body.id])
  expect((await call('POST', '', { instanceId: 'vm-1', name: 'before' })).status).toBe(409)
  expect((await call('POST', '', { instanceId: 'vm-none', name: 'x' })).status).toBe(404)

  await client.operations.wait((await client.instances.update('vm-1', { config: { 'limits.cpu': '4' } })).id)
  expect((await call('POST', `/${taken.body.id}/restore`)).status).toBe(409) // still running
  await db.update(instances).set({ state: 'stopped' }).where(eq(instances.id, 'vm-1'))
  expect((await call('POST', `/${taken.body.id}/restore`)).body.status).toBe('restoring')
  await runJobs()
  expect((await client.instances.get('vm-1')).config['limits.cpu']).toBe('1')
  expect((await call('GET', `?instanceId=vm-1`)).body.map((s: { status: string }) => s.status)).toEqual(['available'])
})

test('deletes a snapshot, and hides those of a terminated instance', async () => {
  const [snapshot] = (await call('GET')).body
  expect((await call('DELETE', `/${snapshot.id}`)).status).toBe(202)
  await runJobs()
  expect((await call('GET', `/${snapshot.id}`)).status).toBe(404)
  expect(await client.instances.snapshots('vm-1').list()).toEqual([])
  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceType, 'instance-snapshot'))
  expect(actions.map((a) => a.action)).toEqual(['instance-snapshot.create.done', 'instance-snapshot.restore.done', 'instance-snapshot.delete.done'])

  await call('POST', '', { instanceId: 'vm-1', name: 'last' })
  await runJobs()
  await db.update(instances).set({ state: 'terminated' }).where(eq(instances.id, 'vm-1'))
  expect((await call('GET')).body).toEqual([])
})
