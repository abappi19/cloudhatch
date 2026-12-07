import { eq } from 'drizzle-orm'
import { afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { images } from '@cloudhatch/feature-images'
import { LEASE_MS, claim, runOne } from '@cloudhatch/jobs'
import { projects } from '@cloudhatch/feature-projects'
import { createToken, createUser, projectMembers } from '@cloudhatch/feature-iam'
import { removalChecks } from '@cloudhatch/feature-nodes'
import { networkUsers } from '@cloudhatch/feature-vpcs'
import { instanceJobs, instancesApi, instancesFeature, instancesQuotaUsage, nodeUsage, nodeUsageSources, resolveAddress, terminateProjectInstances } from '..'
import { call, fake, insertKey, node, project, runJobs } from './fixtures'

const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-instances-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async () => {
  const { incus } = await import('@cloudhatch/incus')
  return { incusFor: (project: string) => incus({ socket, project }), removalChecks: [] }
})
// Subnet subnet-a in VPC vpc-a is the only one there is; `publicIps` are the elastic IPs.
const publicIps = vi.hoisted(() => new Map<string, string>())
// The default network: made with the first launch that names none, and `ready` once Incus has it.
const defaults = vi.hoisted(() => ({ ready: true, made: 0 }))
vi.mock('@cloudhatch/feature-vpcs', () => ({
  networkUsers: [],
  ensureDefaultNetwork: async () => ((defaults.made += 1), { vpcId: 'vpc-default', subnetId: 'subnet-default', securityGroupId: 'sg-default' }),
  networkReady: async () => defaults.ready,
  disassociateFromInstance: async () => {},
  nicDevice: async (_: string, { subnetId, securityGroupIds = [] }: { subnetId: string; securityGroupIds?: string[] }) => {
    if (!['subnet-a', 'subnet-default'].includes(subnetId)) throw { response: 'Subnet not found' }
    return { type: 'nic', network: `net-${subnetId}`, ...(securityGroupIds.length ? { 'security.acls': securityGroupIds.join(',') } : {}) }
  },
  getSubnet: async (_: string, id: string) => ({ id, vpcId: id === 'subnet-default' ? 'vpc-default' : 'vpc-a' }),
  publicAddressOf: async (_: string, instanceId: string) => publicIps.get(instanceId),
}))
const incus = fake(socket)
afterEach(() => vi.useRealTimers())

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIN4v0+U2BcZDn8NXRm15BMV1B6/++insHvnPbJGXj0oX'
const launch = (body: Record<string, unknown> = {}) => call('POST', '', { name: 'web', instanceType: 't2.small', imageId: 'debian-12', ...body })

test('launches an instance on a node with its type, user data and key', async () => {
  const keyPairId = await insertKey(KEY)
  const res = await launch({ keyPairId, userData: '#cloud-config\npackages: [nginx]\n' })
  expect(res.status).toBe(202)
  expect(res.body).toMatchObject({ name: 'web', kind: 'vm', state: 'pending', nodeId: null })

  await runJobs()
  expect((await call('GET', `/${res.body.id}`)).body).toMatchObject({ state: 'running', nodeId: node!.id })
  expect(incus.instances.get(res.body.id)).toMatchObject({
    type: 'virtual-machine',
    status: 'Running',
    config: {
      'limits.cpu': '1',
      'limits.memory': '2048MiB',
      'cloud-init.user-data': '#cloud-config\npackages: [nginx]\n',
      'cloud-init.vendor-data': `#cloud-config\nssh_authorized_keys:\n  - ${KEY}\npackages:\n  - openssh-server\nruncmd:\n  - [systemctl, enable, --now, ssh]\n`,
    },
    devices: { root: { type: 'disk', path: '/', pool: 'default', size: '20GiB' } },
  })
})

test('refuses a VM, with the reason, when no node can run VMs, and still launches a container', async () => {
  await db.update(nodes).set({ kvm: false, kvmReason: 'QEMU is not installed' })
  try {
    expect(await launch({})).toMatchObject({ status: 409, body: 'No node in this cluster can run VMs (QEMU is not installed). Launch a container instead.' })
    expect((await launch({ kind: 'container' })).status).toBe(202)
  } finally {
    await db.update(nodes).set({ kvm: true, kvmReason: null })
  }
})

test('refuses an unknown type, image or key pair', async () => {
  expect(await launch({ instanceType: 't-huge' })).toMatchObject({ status: 400, body: 'There is no instance type t-huge' })
  expect(await launch({ imageId: 'ami-none' })).toMatchObject({ status: 400, body: 'Image ami-none is not available' })
  expect(await launch({ keyPairId: 'key-none' })).toMatchObject({ status: 400, body: 'There is no key pair key-none' })
  expect((await call('GET', '/i-none')).status).toBe(404)
})

test('stops, starts, reboots, resizes and reads the console of an instance', async () => {
  const { body: instance } = await launch({ kind: 'container' })
  await runJobs()
  expect((await call('POST', `/${instance.id}/start`)).status).toBe(409)
  expect((await call('PATCH', `/${instance.id}`, { instanceType: 't2.medium' })).status).toBe(409)

  expect((await call('POST', `/${instance.id}/stop`)).body).toMatchObject({ state: 'stopping' })
  await runJobs()
  expect(incus.instances.get(instance.id)?.status).toBe('Stopped')
  expect((await call('PATCH', `/${instance.id}`, { instanceType: 't2.medium' })).body).toMatchObject({ state: 'resizing' })
  await runJobs()
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'stopped', instanceType: 't2.medium' })
  expect(incus.instances.get(instance.id)).toMatchObject({ config: { 'limits.cpu': '2', 'limits.memory': '4096MiB' }, devices: { root: { size: '40GiB' } } })

  await call('POST', `/${instance.id}/start`)
  await runJobs()
  expect((await call('POST', `/${instance.id}/reboot`)).body).toMatchObject({ state: 'rebooting' })
  await runJobs()
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'running' })
  expect((await call('GET', `/${instance.id}/console-log`)).body).toBe(`${instance.id} login: `)

  const done = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceId, instance.id))
  expect(done.map((a) => a.action)).toEqual([
    'instance.create.done',
    'instance.stop.done',
    'instance.resize.done',
    'instance.start.done',
    'instance.reboot.done',
  ])
})

test('makes an image from a stopped instance and launches from it', async () => {
  const { body: source } = await launch({ kind: 'container' })
  await runJobs()
  expect((await call('POST', `/${source.id}/create-image`, { name: 'golden' })).status).toBe(409)
  await call('POST', `/${source.id}/stop`)
  await runJobs()
  const { status, body: image } = await call('POST', `/${source.id}/create-image`, { name: 'golden' })
  expect(status).toBe(202)
  await runJobs()
  expect(await launch({ imageId: image.id })).toMatchObject({ status: 400, body: `Image ${image.id} is for containers` })

  const { body: copy } = await launch({ imageId: image.id, kind: 'container' })
  await runJobs()
  expect((await call('GET', `/${copy.id}`)).body).toMatchObject({ state: 'running', nodeId: node!.id })
  const [{ fingerprint }] = await db.select({ fingerprint: images.fingerprint }).from(images).where(eq(images.id, image.id))
  expect(incus.instances.get(copy.id)).toBeDefined()
  expect(incus.images.has(fingerprint!)).toBe(true)
})

test('terminates an instance and deletes it from Incus', async () => {
  const { body: instance } = await launch({ kind: 'container' })
  await runJobs()
  expect((await call('DELETE', `/${instance.id}`)).body).toMatchObject({ state: 'shutting-down' })
  await runJobs()
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'terminated' })
  expect(incus.instances.has(instance.id)).toBe(false)
  expect((await call('DELETE', `/${instance.id}`)).status).toBe(409)
})

test('terminates an instance no node has room for', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  await db.update(nodes).set({ cpus: 4 })
  const { body: instance } = await launch({ instanceType: 't2.2xlarge' })
  await runJobs(6)
  await db.update(nodes).set({ cpus: 64 })
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'terminated', nodeId: null })
  const [job] = await db.select().from(jobs).where(eq(jobs.resourceId, instance.id))
  expect(job).toMatchObject({ status: 'failed', error: 'No node has room for a t2.2xlarge vm' })
})

test('resumes a create that crashed after Incus made the instance, without making it twice', async () => {
  const { body: instance } = await launch({ kind: 'container' })
  // A worker places it and makes it in Incus, then dies before the engine saves the step.
  const job = (await claim('dead-worker'))!
  const placed = await instanceJobs['instance.create']!(job)
  expect(placed).toEqual({ next: 'create' })
  await instanceJobs['instance.create']!({ ...job, step: 'create' })
  expect(incus.instances.has(instance.id)).toBe(true)

  // Its lease runs out, another worker takes the job from the step it saved and finishes it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() + LEASE_MS + 1000)
  expect(await runOne(instanceJobs, 'worker-2')).toBe(true)
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'running' })
  expect([...incus.instances.keys()].filter((name) => name === instance.id)).toHaveLength(1)
})

test('launches once per client token, for auto-scaling', async () => {
  const input = { projectId: project!.id, token: 'asg-1-0', name: 'asg-1', template: { instanceType: 't2.small', image: 'debian-12' }, actor: 'system' }
  const id = await instancesApi.launch(input)
  expect(await instancesApi.launch(input)).toBe(id)
  await runJobs()
  expect(await instancesApi.status(project!.id, id)).toBe('running')
  await instancesApi.terminate({ projectId: project!.id, instanceId: id, actor: 'system' })
  await instancesApi.terminate({ projectId: project!.id, instanceId: id, actor: 'system' })
  await runJobs()
  expect(await instancesApi.status(project!.id, id)).toBe('terminated')
  await expect(instancesApi.launch({ ...input, token: 'asg-1-1', template: { instanceType: 't-huge', image: 'debian-12' } })).rejects.toThrow(
    'no instance type',
  )
})

test('takes quota at launch and on a bigger resize, and gives it back at terminate', async () => {
  const quota = async (limit?: number | null) => {
    const path = `http://localhost/v1/projects/${project!.id}/quotas`
    const headers = { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' }
    if (limit !== undefined) await projects.handle(new Request(`${path}/vcpus`, { method: 'PUT', headers, body: JSON.stringify({ limit }) }))
    const all = await (await projects.handle(new Request(path, { headers }))).json()
    return all.find((q: { resource: string }) => q.resource === 'vcpus').used as number
  }
  const before = await quota()
  await quota(before + 2)
  const { body: instance } = await launch({ kind: 'container', instanceType: 't2.medium' })
  expect(await quota()).toBe(before + 2)
  expect(await launch({ kind: 'container' })).toMatchObject({ status: 403, body: 'The project’s vcpus quota is used up' })

  await runJobs()
  await call('POST', `/${instance.id}/stop`)
  await runJobs()
  expect(await call('PATCH', `/${instance.id}`, { instanceType: 't2.xlarge' })).toMatchObject({ status: 403, body: 'The project’s vcpus quota is used up' })
  // A smaller type gives back what it frees once the resize is done.
  await call('PATCH', `/${instance.id}`, { instanceType: 't2.small' })
  expect(await quota()).toBe(before + 2)
  await runJobs()
  expect(await quota()).toBe(before + 1)
  // A bigger one takes it at once, and gives it back when the resize fails for good.
  await quota(null)
  incus.instances.delete(instance.id)
  await call('PATCH', `/${instance.id}`, { instanceType: 't2.xlarge' })
  expect(await quota()).toBe(before + 4)
  vi.useFakeTimers({ toFake: ['Date'] })
  await runJobs(6)
  expect(await quota()).toBe(before + 1)
  await call('DELETE', `/${instance.id}`)
  await runJobs()
  expect(await quota()).toBe(before)
})

test('puts an instance in its subnet, keeps the subnet and VPC from being deleted, and resolves its address', async () => {
  expect(await launch({ subnetId: 'subnet-b' })).toMatchObject({ status: 400, body: 'Subnet not found' })
  expect(await launch({ securityGroupIds: ['sg-a'] })).toMatchObject({ status: 400, body: 'Security groups need a subnet' })
  const { body: instance } = await launch({ kind: 'container', subnetId: 'subnet-a', securityGroupIds: ['sg-a'], rootDiskGb: 50 })
  expect(instance).toMatchObject({ securityGroupIds: ['sg-a'], rootDiskGb: 50, privateIp: null, publicIp: null })
  await runJobs()
  expect(incus.instances.get(instance.id)?.devices).toMatchObject({
    eth0: { type: 'nic', network: 'net-subnet-a', 'security.acls': 'sg-a' },
    root: { size: '50GiB' },
  })
  publicIps.set(instance.id, '203.0.113.7')
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ privateIp: expect.stringMatching(/^10\.0\.0\.\d+$/), publicIp: '203.0.113.7' })
  expect(await resolveAddress(project!.id, instance.id)).toMatch(/^10\.0\.0\.\d+$/)
  const [inNetwork] = networkUsers
  expect(await inNetwork!('subnet', 'subnet-a')).toBe(`instance ${instance.id}`)
  expect(await inNetwork!('vpc', 'vpc-a')).toBe(`instance ${instance.id}`)
  expect(await inNetwork!('vpc', 'vpc-b')).toBeUndefined()

  await call('DELETE', `/${instance.id}`)
  await runJobs()
  expect(await inNetwork!('subnet', 'subnet-a')).toBeUndefined()
})

test('places only where what every source has placed leaves room, disk included', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const before = (await nodeUsage()).get(node!.id) ?? { cpus: 0, memoryMb: 0, diskGb: 0 }
  // A managed service, say, holds all but one CPU, and the node's disk is nearly provisioned.
  nodeUsageSources.push(async () => [{ nodeId: node!.id, cpus: 63 - before.cpus, memoryMb: 1024, diskGb: 0 }])
  expect((await nodeUsage()).get(node!.id)).toEqual({ cpus: 63, memoryMb: before.memoryMb + 1024, diskGb: before.diskGb })
  const { body: tooBig } = await launch({ kind: 'container', instanceType: 't2.medium' })
  await runJobs(6)
  expect((await call('GET', `/${tooBig.id}`)).body).toMatchObject({ state: 'terminated', nodeId: null })

  await db.update(nodes).set({ diskGb: before.diskGb + 5 }) // a t2.micro needs 10
  const { body: noDisk } = await launch({ kind: 'container', instanceType: 't2.micro' })
  await runJobs(6)
  expect((await call('GET', `/${noDisk.id}`)).body).toMatchObject({ state: 'terminated' })
  await db.update(nodes).set({ diskGb: null })
  nodeUsageSources.pop()
})

test('terminates every instance of a deleted project, once each', async () => {
  await launch({ kind: 'container' })
  await runJobs()
  expect((await instancesQuotaUsage(project!.id)).instances).toBeGreaterThan(0)
  await terminateProjectInstances(project!.id)
  await terminateProjectInstances(project!.id)
  await runJobs()
  expect(await instancesQuotaUsage(project!.id)).toEqual({ instances: 0, vcpus: 0, memoryMb: 0, diskGb: 0 })
  expect((await call('GET')).body.every((i: { state: string }) => i.state === 'terminated')).toBe(true)
  expect([...incus.instances.values()].filter((i) => i.project === project!.id)).toEqual([])
})

test('shows user data, which often holds secrets, only to editors and only at /user-data', async () => {
  const userData = '#cloud-config\npassword: hunter2\n'
  const { body: instance } = await launch({ kind: 'container', userData })
  for (const shown of [instance, (await call('GET', `/${instance.id}`)).body, ...(await call('GET')).body])
    expect(JSON.stringify(shown)).not.toContain('hunter2')
  expect((await call('GET', `/${instance.id}/user-data`)).body).toEqual({ userData })

  const viewer = (await createUser({ username: 'viewer', password: 'correct horse battery' }))!
  await db.insert(projectMembers).values({ projectId: project!.id, userId: viewer.id, role: 'viewer' })
  const { token } = await createToken(viewer.id, 'test')
  const asViewer = (path: string) =>
    instancesFeature.handle(new Request(`http://localhost/v1/projects/${project!.id}/instances${path}`, { headers: { authorization: `Bearer ${token}` } }))
  expect(await (await asViewer(`/${instance.id}`)).text()).not.toContain('hunter2')
  expect((await asViewer(`/${instance.id}/user-data`)).status).toBe(403)
})

test('a node with instances on it reports them, so it is not removed', async () => {
  await launch({ kind: 'container' })
  await runJobs()
  const [check] = removalChecks
  expect(await check!(node!.id)).toMatch(/^\d+ instances? runs? on this node$/)
  expect(await check!('node-none')).toBeUndefined()
})

test('an instance is stopped over real HTTP too, where Bun routes and its params object is fixed', async () => {
  const { instancesFeature } = await import('../index')
  const { body: instance } = await launch({ kind: 'container' })
  await runJobs()
  instancesFeature.listen(0)
  const res = await fetch(`http://localhost:${instancesFeature.server!.port}/v1/projects/${project!.id}/instances/${instance.id}/stop`, {
    method: 'POST',
    headers: { authorization: 'Bearer test-admin-token' },
  })
  instancesFeature.server!.stop(true)
  expect(res.status).toBe(202)
  expect((await call('POST', `/${instance.id}/explode`)).status).toBe(404)
})

test('grows the root disk of a running instance, never shrinks it, and counts it against the quota', async () => {
  const { body: instance } = await launch({ kind: 'container' })
  await runJobs()
  expect(await call('PATCH', `/${instance.id}`, { rootDiskGb: 10 })).toMatchObject({ status: 400, body: 'The root disk is 20 GB and can only grow' })
  expect((await call('PATCH', `/${instance.id}`, { rootDiskGb: 50 })).body).toMatchObject({ state: 'resizing' })
  await runJobs()
  expect((await call('GET', `/${instance.id}`)).body).toMatchObject({ state: 'running', rootDiskGb: 50, instanceType: 't2.small' })
  expect(incus.instances.get(instance.id)?.devices).toMatchObject({ root: { size: '50GiB' } })
  expect((await instancesQuotaUsage(project!.id)).diskGb).toBeGreaterThanOrEqual(50)
})

test('a VM from an image that needs secureboot off is made with it off, so it starts', async () => {
  incus.instances.clear()
  const res = await launch({ imageId: 'alpine-3.22' })
  await runJobs()
  expect((await call('GET', `/${res.body.id}`)).body).toMatchObject({ state: 'running' })
  expect(incus.instances.get(res.body.id)?.config).toMatchObject({ 'security.secureboot': 'false' })
})

test('a launch with no network goes in the default one, once Incus has it', async () => {
  incus.instances.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  defaults.ready = false
  const res = await launch()
  expect(res.body).toMatchObject({ subnetId: 'subnet-default', securityGroupIds: ['sg-default'] })
  await runJobs()
  expect((await call('GET', `/${res.body.id}`)).body).toMatchObject({ state: 'pending' }) // waiting for the subnet
  expect(incus.instances.has(res.body.id)).toBe(false)

  defaults.ready = true
  await runJobs(2)
  expect((await call('GET', `/${res.body.id}`)).body).toMatchObject({ state: 'running' })
  expect(incus.instances.get(res.body.id)?.devices).toMatchObject({ eth0: { type: 'nic', network: 'net-subnet-default', 'security.acls': 'sg-default' } })
  expect(defaults.made).toBeGreaterThan(0)
})
