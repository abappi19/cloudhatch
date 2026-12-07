import { eq } from 'drizzle-orm'
import { expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { instancesFeature, moveBlockers } from '..'
import { call, fake, node, runJobs } from './fixtures'

// One fake Incus is the whole cluster: an instance's `location` is the member (node) it is on.
const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-maintenance-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async () => {
  const { incus } = await import('@cloudhatch/incus')
  return { incusFor: (project?: string, target?: string) => incus({ socket, project, target }), removalChecks: [] }
})
vi.mock('@cloudhatch/feature-vpcs', () => ({
  networkUsers: [],
  disassociateFromInstance: async () => {},
  publicAddressOf: async () => undefined,
  ensureDefaultNetwork: async () => ({ vpcId: 'vpc-d', subnetId: 'subnet-d', securityGroupId: 'sg-d' }),
  networkReady: async () => true,
  nicDevice: async () => ({ type: 'nic', network: 'net-subnet-d' }),
}))
const incus = fake(socket)

const maintenance = (method: string, nodeId: string, query = '') =>
  instancesFeature.handle(
    new Request(`http://localhost/v1/cluster/nodes/${nodeId}/maintenance${query}`, { method, headers: { authorization: 'Bearer test-admin-token' } }),
  )
const launch = async (body: Record<string, unknown>) => (await call('POST', '', { name: 'web', instanceType: 't2.small', imageId: 'debian-12', ...body })).body

test('previews, then moves every instance it can off a node in maintenance, and ends it', async () => {
  const vm = await launch({ kind: 'vm' })
  const container = await launch({ kind: 'container' })
  const stopped = await launch({ kind: 'container' })
  const pinned = await launch({ kind: 'container' })
  await runJobs()
  await call('POST', `/${stopped.id}/stop`)
  await runJobs()
  expect(incus.instances.get(vm.id)?.location).toBe(node!.id)
  moveBlockers.push(async (nodeId) => (nodeId === node!.id ? [{ instanceId: pinned.id, reason: 'volume vol-1 is attached' }] : []))

  // Nowhere to go until a second node joins.
  const alone = await (await maintenance('POST', node!.id, '?preview=1')).json()
  expect(alone.moves.find((m: { instanceId: string }) => m.instanceId === vm.id)).toMatchObject({ to: null, reason: 'No other node has room' })
  const [other] = await db
    .insert(nodes)
    .values({ name: 'node-2', roles: ['compute'], status: 'ready', arch: 'x86_64', cpus: 64, memoryMb: 262144, kvm: true })
    .returning()
  const preview = await (await maintenance('POST', node!.id, '?preview=1')).json()
  expect(preview.moves.map((m: { instanceId: string; to: string | null }) => [m.instanceId, m.to])).toEqual([
    [vm.id, other!.id],
    [container.id, other!.id],
    [stopped.id, other!.id],
    [pinned.id, null],
  ])
  expect((await db.select().from(nodes).where(eq(nodes.id, node!.id)).get())!.status).toBe('ready') // a preview changes nothing

  expect((await maintenance('POST', node!.id)).status).toBe(202)
  await runJobs()
  for (const moved of [vm, container, stopped]) {
    expect(incus.instances.get(moved.id)?.location).toBe(other!.id)
    expect((await call('GET', `/${moved.id}`)).body.nodeId).toBe(other!.id)
  }
  expect(incus.instances.get(vm.id)?.status).toBe('Running') // live
  expect(incus.instances.get(container.id)?.status).toBe('Running') // stopped, moved and started
  expect(incus.instances.get(stopped.id)?.status).toBe('Stopped')
  expect(incus.instances.get(pinned.id)?.location).toBe(node!.id)

  // A node in maintenance takes nothing new.
  const fresh = await launch({ kind: 'container' })
  await runJobs()
  expect((await call('GET', `/${fresh.id}`)).body.nodeId).toBe(other!.id)

  expect(await (await maintenance('DELETE', node!.id)).json()).toEqual({ status: 'ready' })
  expect((await maintenance('DELETE', node!.id)).status).toBe(409)
  expect((await maintenance('POST', 'node-none', '?preview=1')).status).toBe(404)
  moveBlockers.pop()
})
