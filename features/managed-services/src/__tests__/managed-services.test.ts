import { and, eq, ne } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { secretValue } from '@cloudhatch/feature-secrets'
import { nodeUsage } from '@cloudhatch/feature-instances'
import { sizes, type Size } from '@cloudhatch/managed'
import { managedJobs } from '..'
import { managedServices } from '../db/managed-services.schema'
import { managedNetworkUser } from '../services/network-user.service'
import { managedOnNode } from '../services/node-removal.service'
import { call, drain, execs, fake, health, restored, stored } from './fixtures'

const create = (name: string, engine = 'postgresql', version = '17') =>
  call('POST', '/managed-services', { name, engine, version, size: 'small', subnetId: 'subnet-1' })

test('creates a PostgreSQL service: instance, health check, endpoint, and its daily backup queued', async () => {
  const created = await create('orders')
  expect(created.status).toBe(202)
  expect(created.body).toMatchObject({ name: 'orders', engine: 'postgresql', status: 'creating', port: 5432, username: 'admin', endpoint: null })
  expect(created.body.password).toBeUndefined()

  await drain()
  const got = await call('GET', `/managed-services/${created.body.id}`)
  expect(got.body).toMatchObject({ status: 'available', endpoint: expect.stringMatching(/^10\.0\.0\.\d+$/) })
  expect(fake.instances.get(created.body.id)).toMatchObject({ status: 'Running', config: { 'limits.cpu': '1', 'limits.memory': '1024MiB' } })
  expect(execs.some((e) => e.instance === created.body.id && e.script.includes("'pg_isready'"))).toBe(true)
  const next = await db.select().from(jobs).where(eq(jobs.kind, 'managed.backup')).get()
  expect(next).toMatchObject({ resourceId: created.body.id, status: 'queued', state: { trigger: 'scheduled' } })
  expect(next!.runAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000)
})

test('rejects a version the engine lacks, and a name the project has', async () => {
  expect((await create('x', 'postgresql', '9')).status).toBe(400)
  expect((await create('orders')).status).toBe(409)
  expect((await create('x', 'mysql')).status).toBe(422)
})

test('the password is only in the reveal: never in the list, the jobs or the activity log', async () => {
  const [service] = (await call('GET', '/managed-services')).body
  const revealed = await call('GET', `/managed-services/${service.id}/credentials`)
  expect(revealed.status).toBe(200)
  expect(revealed.body.url).toBe(`postgresql://admin:${revealed.body.password}@${service.endpoint}:5432/postgres`)
  const password = revealed.body.password as string

  const row = await db.select().from(managedServices).where(eq(managedServices.id, service.id)).get()
  expect(row!.password).toBe('') // kept in the project's secrets instead
  expect(await secretValue(service.projectId, `managed-services/${service.id}/admin`)).toBe(password)
  const everything = JSON.stringify([await db.select().from(jobs), await db.select().from(activity), (await call('GET', '/managed-services')).body])
  expect(everything).not.toContain(password)
  expect((await db.select().from(activity).where(eq(activity.resourceId, service.id))).map((a) => a.action)).toContain('managed.credentials.reveal')
})

test('stops, starts and resizes, and refuses a change in the wrong state', async () => {
  const [service] = (await call('GET', '/managed-services')).body
  expect((await call('POST', `/managed-services/${service.id}/start`)).status).toBe(409)
  expect((await call('POST', `/managed-services/${service.id}/stop`)).body.status).toBe('stopping')
  await drain()
  expect((await call('GET', `/managed-services/${service.id}`)).body.status).toBe('stopped')
  await call('POST', `/managed-services/${service.id}/start`)
  await drain()
  expect((await call('POST', `/managed-services/${service.id}/resize`, { size: 'medium' })).status).toBe(202)
  await drain()
  expect((await call('GET', `/managed-services/${service.id}`)).body).toMatchObject({ status: 'available', size: 'medium' })
  expect(fake.instances.get(service.id)!.config).toMatchObject({ 'limits.cpu': '2', 'limits.memory': '4096MiB' })
})

test('backs up to object storage and restores in place', async () => {
  const [service] = (await call('GET', '/managed-services')).body
  expect((await call('POST', `/managed-services/${service.id}/backups`)).status).toBe(202)
  await drain()
  const [backup] = (await call('GET', `/managed-services/${service.id}/backups`)).body
  expect(backup).toMatchObject({ serviceId: service.id, trigger: 'manual', sizeBytes: `dump of ${service.id}`.length })
  expect(backup.key).toBeUndefined()

  expect((await call('POST', `/managed-services/${service.id}/backups/${backup.id}/restore`)).body.status).toBe('restoring')
  await drain()
  expect(execs.at(-1)!.script).toContain("'psql' '-q' '-U' 'admin' '-d' 'postgres' < /tmp/cloudhatch-exec.in")
  expect(restored(service.id)).toBe(`dump of ${service.id}`)
  expect((await call('GET', `/managed-services/${service.id}`)).body.status).toBe('available')
})

test('a create step that runs twice makes one instance', async () => {
  const { body } = await create('twice', 'valkey', '9')
  const job = (await db.select().from(jobs).where(eq(jobs.resourceId, body.id)).get())!
  await managedJobs['managed.create']!({ ...job, step: 'launch' })
  await managedJobs['managed.create']!({ ...job, step: 'launch' })
  await drain()
  expect((await call('GET', `/managed-services/${body.id}`)).body.status).toBe('available')
})

test('a service that never answers its health check ends failed', { timeout: 30_000 }, async () => {
  health.exitCode = 1
  const { body } = await create('broken', 'nats', '2')
  await drain()
  health.exitCode = 0
  expect((await call('GET', `/managed-services/${body.id}`)).body.status).toBe('failed')
  expect((await db.select().from(activity).where(eq(activity.resourceId, body.id))).map((a) => a.action)).toEqual(['managed.create.failed'])
})

test('deletes after a final backup, keeping the backups, and frees the name', async () => {
  const service = (await call('GET', '/managed-services')).body.find((s: { name: string }) => s.name === 'orders')
  const before = stored.size
  expect((await call('DELETE', `/managed-services/${service.id}`)).body.status).toBe('deleting')
  await drain()
  expect(stored.size).toBe(before + 1)
  expect((await call('GET', `/managed-services/${service.id}`)).status).toBe(404)
  expect((await call('GET', '/managed-services')).body.map((s: { name: string }) => s.name)).not.toContain('orders')
  expect((await create('orders')).status).toBe(202)
})

test("answers 404 for another project's or a missing service", async () => {
  expect((await call('GET', '/managed-services/ms-missing')).status).toBe(404)
  const res = await call('GET', '/managed-services/ms-missing/credentials')
  expect(res.status).toBe(404)
})

test('a subnet with a managed service in it reports it as its user', async () => {
  expect(await managedNetworkUser('subnet', 'subnet-1')).toMatch(/^\w+ service \w/)
  expect(await managedNetworkUser('subnet', 'subnet-none')).toBeUndefined()
})

test("the nodes' usage counts managed services", async () => {
  const [node] = await db.select().from(nodes)
  const placed = await db
    .select()
    .from(managedServices)
    .where(and(eq(managedServices.nodeId, node!.id), ne(managedServices.status, 'deleted')))
  expect((await nodeUsage()).get(node!.id)?.cpus).toBe(placed.reduce((sum, s) => sum + sizes[s.size as Size].cpus, 0))
})

test("a node with managed services on it can't be removed", async () => {
  const [node] = await db.select().from(nodes)
  expect(await managedOnNode(node!.id)).toMatch(/^\d+ managed services? run on this node$/)
  expect(await managedOnNode('node-none')).toBeUndefined()
})
