import { Database } from 'bun:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { desc, eq } from 'drizzle-orm'
import { afterAll, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { runOne } from '@cloudhatch/jobs'
import { clusterHealth, operationsFeature, operationsHandlers, scheduleBackups } from '..'

// The tests' database is in memory, so the backup job is pointed at a database file of its own.
const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-operations-'))
afterAll(() => rmSync(dir, { recursive: true }))
const dbPath = join(dir, 'cloudhatch.db')
new Database(dbPath, { create: true }).run('CREATE TABLE jobs (id TEXT)')
const uploaded: string[] = []
const handlers = operationsHandlers({
  dbPath,
  dir: join(dir, 'backups'),
  upload: async ({ name }) => {
    uploaded.push(name)
  },
})

test('the backup job backs up, uploads, logs, and comes back a day later; scheduling twice keeps one job', async () => {
  await scheduleBackups()
  await scheduleBackups()
  expect(await db.select().from(jobs)).toHaveLength(1)
  expect(await runOne(handlers, 'test')).toBe(true)
  expect(uploaded).toHaveLength(1)
  const [job] = await db.select().from(jobs)
  expect(job).toMatchObject({ status: 'queued', kind: 'operations.backup' })
  expect(job!.runAt.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000)
  const [entry] = await db.select().from(activity).where(eq(activity.resourceId, 'cluster-database'))
  expect(entry).toMatchObject({ action: 'cluster.backup.done', message: `${uploaded[0]}, uploaded` })
  expect((await clusterHealth(join(dir, 'backups'))).lastBackup?.name).toBe(uploaded[0])
})

test('backing up now makes the waiting job due', async () => {
  await scheduleBackups({ now: true })
  const [job] = await db.select().from(jobs)
  expect(job!.runAt.getTime()).toBeLessThanOrEqual(Date.now())
})

test('a failed upload keeps the local backup and says so', async () => {
  await runOne(operationsHandlers({ dbPath, dir: join(dir, 'backups'), upload: () => Promise.reject(new Error('no bucket')) }), 'test')
  const [entry] = await db.select().from(activity).orderBy(desc(activity.id)).limit(1)
  expect(entry).toMatchObject({ action: 'cluster.backup.done', message: expect.stringContaining(', not uploaded: no bucket') })
})

test('a failed backup is logged and the job goes on', async () => {
  await scheduleBackups({ now: true })
  await runOne(operationsHandlers({ dbPath: ':memory:' }), 'test')
  const actions = (await db.select().from(activity)).map((a) => a.action)
  expect(actions.at(-1)).toBe('cluster.backup.failed')
  expect((await db.select().from(jobs))[0]!.status).toBe('queued')
})

const get = (path: string) => operationsFeature.handle(new Request(`http://localhost${path}`, { headers: { authorization: 'Bearer test-admin-token' } }))

test('health lists the nodes and the job queue, and is degraded by an offline node or a failed job', async () => {
  await db.insert(nodes).values({ name: 'n1', roles: ['compute'], status: 'ready' })
  let health = await (await get('/v1/cluster/health')).json()
  expect(health).toMatchObject({ status: 'ok', database: true, jobs: { queued: 1, running: 0, failedLastDay: 0 } })
  expect(health.nodes.map((n: { name: string }) => n.name)).toEqual(['n1'])
  expect(health.services).toEqual([
    { name: 'metrics', configured: false, up: false },
    { name: 'logs', configured: false, up: false },
  ])
  await db.insert(nodes).values({ name: 'n2', roles: ['compute'], status: 'offline' })
  expect((await (await get('/v1/cluster/health')).json()).status).toBe('degraded')
  await db.update(nodes).set({ status: 'ready' })
  await db.insert(jobs).values({ kind: 'instance.create', resourceType: 'instance', resourceId: 'i-1', status: 'failed', error: 'boom' })
  health = await (await get('/v1/cluster/health')).json()
  expect(health).toMatchObject({ status: 'degraded', jobs: { failedLastDay: 1, recentFailures: [{ kind: 'instance.create', error: 'boom' }] } })
})

test('backups can be listed and asked for', async () => {
  expect((await get('/v1/cluster/backups')).status).toBe(200)
  const res = await operationsFeature.handle(
    new Request('http://localhost/v1/cluster/backups', { method: 'POST', headers: { authorization: 'Bearer test-admin-token' } }),
  )
  expect(res.status).toBe(202)
})
