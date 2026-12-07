import { afterAll, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { instances } from '@cloudhatch/feature-instances'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { projects as projectsFeature } from '@cloudhatch/feature-projects'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { deleteProjectVolumes, volumeJobs, volumesFeature } from '..'

const socket = join(tmpdir(), `cloudhatch-volumes-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })
const jobs = volumeJobs(() => client)
const runJobs = async () => {
  while (await runOne(jobs, 'test'));
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const base = `http://localhost/v1/projects/${project!.id}/volumes`
const call = async (method: string, path = '', body?: unknown) => {
  const res = await volumesFeature.handle(
    new Request(base + path, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

const node = { roles: ['compute' as const], status: 'ready' as const, kvm: true, cpus: 4, memoryMb: 8192 }
await db.insert(nodes).values([
  { id: 'node-a', name: 'a', ...node },
  { id: 'node-b', name: 'b', ...node, memoryMb: 4096 },
])
const vm = { projectId: project!.id, kind: 'vm' as const, instanceType: 't2.small', imageId: 'debian-12', state: 'running' as const }
await db.insert(instances).values([
  { id: 'vm-1', name: 'vm-1', nodeId: 'node-a', ...vm },
  { id: 'vm-2', name: 'vm-2', nodeId: 'node-b', ...vm },
])
await client.operations.wait((await client.instances.create({ name: 'vm-1', type: 'virtual-machine', source: { type: 'image', alias: 'debian/12' } })).id)

test('creates a block volume in Incus through its job', async () => {
  const created = await call('POST', '', { name: 'data', sizeGib: 10, readLimit: '500iops' })
  // The scheduler picks node-a, the one with the most free memory.
  expect(created).toMatchObject({ status: 202, body: { name: 'data', sizeGib: 10, status: 'creating', nodeId: 'node-a' } })
  await runJobs()
  expect((await call('GET', `/${created.body.id}`)).body.status).toBe('available')
  expect(await client.storage('default').volumes.get(created.body.id)).toMatchObject({ content_type: 'block', config: { size: '10GiB' }, description: 'data' })
  expect((await call('POST', '', { name: 'data', sizeGib: 1 })).status).toBe(409)
  expect((await call('POST', '', { name: 'bad', sizeGib: 1, writeLimit: 'fast' })).status).toBe(422)
})

test('attaches, grows and limits, then detaches and deletes a volume', async () => {
  const [volume] = (await call('GET')).body
  expect((await call('POST', `/${volume.id}/attach`, { instanceId: 'vm-2' })).status).toBe(409) // on node-b
  expect((await call('POST', `/${volume.id}/attach`, { instanceId: 'vm-none' })).status).toBe(404)
  expect(await call('POST', `/${volume.id}/attach`, { instanceId: 'vm-1' })).toMatchObject({ status: 202, body: { status: 'attaching' } })
  await runJobs()
  expect((await client.instances.get('vm-1')).devices[volume.id]).toEqual({ type: 'disk', pool: 'default', source: volume.id, 'limits.read': '500iops' })
  expect((await call('DELETE', `/${volume.id}`)).status).toBe(409)

  expect((await call('PATCH', `/${volume.id}`, { sizeGib: 5 })).status).toBe(400)
  expect((await call('PATCH', `/${volume.id}`, { sizeGib: 20, readLimit: null, writeLimit: '100MB' })).body.status).toBe('updating')
  await runJobs()
  expect((await call('GET', `/${volume.id}`)).body).toMatchObject({ status: 'in-use', sizeGib: 20, readLimit: null, instanceId: 'vm-1' })
  expect((await client.storage('default').volumes.get(volume.id)).config.size).toBe('20GiB')
  expect((await client.instances.get('vm-1')).devices[volume.id]).toEqual({ type: 'disk', pool: 'default', source: volume.id, 'limits.write': '100MB' })

  await call('POST', `/${volume.id}/detach`)
  await runJobs()
  expect((await client.instances.get('vm-1')).devices).toEqual({})
  expect((await call('DELETE', `/${volume.id}`)).status).toBe(202)
  await runJobs()
  expect((await call('GET', `/${volume.id}`)).status).toBe(404)
  expect(await client.storage('default').volumes.list()).toEqual([])

  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceId, volume.id))
  expect(actions.map((a) => a.action)).toEqual(['volume.create.done', 'volume.attach.done', 'volume.update.done', 'volume.detach.done', 'volume.delete.done'])
})

test("makes a volume on its instance's node", async () => {
  const created = await call('POST', '', { name: 'for-vm-2', sizeGib: 1, instanceId: 'vm-2' })
  expect(created.body.nodeId).toBe('node-b')
  await runJobs()
  await call('DELETE', `/${created.body.id}`)
  await runJobs()
})

test("a deleted project's volumes are detached and deleted", async () => {
  const volume = (await call('POST', '', { name: 'left', sizeGib: 2 })).body
  await runJobs()
  await call('POST', `/${volume.id}/attach`, { instanceId: 'vm-1' })
  await runJobs()
  await deleteProjectVolumes(project!.id)
  await deleteProjectVolumes(project!.id) // a second run queues nothing more
  await runJobs()
  expect((await call('GET')).body).toEqual([])
  expect((await client.instances.get('vm-1')).devices).toEqual({})
  expect(await client.storage('default').volumes.list()).toEqual([])
})

test('places a volume where there is disk left, counting the volumes already there', async () => {
  // Each node has a VM with a 20 GiB root disk: 15 GiB left on a, 5 on b.
  await db.update(nodes).set({ diskGb: 35 }).where(eq(nodes.id, 'node-a'))
  await db.update(nodes).set({ diskGb: 25 }).where(eq(nodes.id, 'node-b'))
  const big = (await call('POST', '', { name: 'big', sizeGib: 12 })).body
  expect(big.nodeId).toBe('node-a')
  await runJobs()
  expect((await call('POST', '', { name: 'more', sizeGib: 8 })).status).toBe(409) // 3 GiB left on a, 5 on b
  await call('DELETE', `/${big.id}`)
  await runJobs()
  await db.update(nodes).set({ diskGb: null })
})

test('answers 404 for a project that does not exist, and 401 without a token', async () => {
  const res = await volumesFeature.handle(
    new Request('http://localhost/v1/projects/prj-none/volumes', { headers: { authorization: 'Bearer test-admin-token' } }),
  )
  expect(res.status).toBe(404)
  expect((await volumesFeature.handle(new Request(base))).status).toBe(401)
})

test('takes disk from the project quota, and gives it back on delete', async () => {
  const quotas = (method = 'GET', body?: unknown) =>
    projectsFeature.handle(
      new Request(`http://localhost/v1/projects/${project!.id}/quotas${method === 'PUT' ? '/diskGb' : ''}`, {
        method,
        headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
  const diskUsed = async () => ((await (await quotas()).json()) as { resource: string; used: number }[]).find((q) => q.resource === 'diskGb')!.used
  await quotas('PUT', { limit: 15 })
  const created = await call('POST', '', { name: 'small', sizeGib: 10 })
  await runJobs()
  expect(await diskUsed()).toBe(10)
  expect((await call('POST', '', { name: 'more', sizeGib: 6 })).status).toBe(403)
  expect((await call('PATCH', `/${created.body.id}`, { sizeGib: 20 })).status).toBe(403)
  await call('DELETE', `/${created.body.id}`)
  await runJobs()
  expect(await diskUsed()).toBe(0)
})

test('an attached volume keeps its instance on the node, and any volume keeps the node in the cluster', async () => {
  const { moveBlockers } = await import('@cloudhatch/feature-instances')
  const { removalChecks } = await import('@cloudhatch/feature-nodes')
  const volume = (await call('POST', '', { name: 'pinned', sizeGib: 1, instanceId: 'vm-1' })).body
  await runJobs()
  await call('POST', `/${volume.id}/attach`, { instanceId: 'vm-1' })
  await runJobs()
  expect((await Promise.all(moveBlockers.map((b) => b('node-a')))).flat()).toContainEqual({
    instanceId: 'vm-1',
    reason: `volume ${volume.id} is attached, and lives on this node`,
  })
  expect(await Promise.all(removalChecks.map((c) => c('node-a')))).toContain('1 volume live on this node')
  expect(await Promise.all(removalChecks.map((c) => c('node-b')))).not.toContain('1 volume live on this node')
})

test('a container takes a filesystem volume, at a path, and not a block one', async () => {
  await db.insert(instances).values({ id: 'ct-1', name: 'ct-1', nodeId: 'node-a', ...vm, kind: 'container' })
  await client.operations.wait((await client.instances.create({ name: 'ct-1', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  const block = await call('POST', '', { name: 'block-ct-1', sizeGib: 1, instanceId: 'ct-1' })
  await runJobs()
  expect((await call('POST', `/${block.body.id}/attach`, { instanceId: 'ct-1' })).body).toContain('only VMs can use')
  const created = await call('POST', '', { name: 'for-ct-1', sizeGib: 1, instanceId: 'ct-1', format: 'filesystem' })
  await runJobs()
  await call('POST', `/${created.body.id}/attach`, { instanceId: 'ct-1' })
  await runJobs()
  expect((await client.instances.get('ct-1')).devices[created.body.id]).toMatchObject({ type: 'disk', path: `/mnt/${created.body.id}` })
  // The fake refuses a container's disk without a path, as Incus does.
  const bare = await client.instances.replace('ct-1', { config: {}, profiles: [], devices: { d: { type: 'disk', pool: 'default', source: 'x' } } })
  await expect(client.operations.wait(bare.id)).rejects.toThrow('path')
  const onBlock = await client.instances.replace('ct-1', {
    config: {},
    profiles: [],
    devices: { d: { type: 'disk', pool: 'default', source: block.body.id, path: '/mnt/x' } },
  })
  await expect(client.operations.wait(onBlock.id)).rejects.toThrow('virtual machines')
  await call('POST', `/${created.body.id}/detach`)
  await runJobs()
  await call('DELETE', `/${created.body.id}`)
  await runJobs()
  await call('DELETE', `/${block.body.id}`)
  await runJobs()
})

test('on nodes without KVM, a filesystem volume is placed and a block volume is not', async () => {
  await db.update(nodes).set({ kvm: false })
  expect((await call('POST', '', { name: 'no-kvm-block', sizeGib: 1 })).status).toBe(409)
  const fs = await call('POST', '', { name: 'no-kvm-fs', sizeGib: 1, format: 'filesystem' })
  expect(fs.status).toBe(202)
  await runJobs()
  await call('DELETE', `/${fs.body.id}`)
  await runJobs()
  await db.update(nodes).set({ kvm: true })
})
