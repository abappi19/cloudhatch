import { eq } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { activityFeature } from '..'
import { accessLog } from '../db/access-log.schema'
import { pruneAccessLog } from '../services/access-log.service'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const call = (method: string, path: string, { token = 'test-admin-token', body }: { token?: string; body?: unknown } = {}) =>
  activityFeature.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'user-agent': 'curl/8.5', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
// The log is written after the answer is sent.
const settle = () => Bun.sleep(20)

test('every API request is logged with who, from where and how it ended', async () => {
  await call('GET', `/v1/projects/${project!.id}/activity`)
  await call('GET', `/v1/projects/${project!.id}/activity`, { token: 'wrong-token-wrong-token' })
  await settle()
  const { items } = await (await call('GET', '/v1/cluster/access-log')).json()
  expect(items.slice(-2).map((e: Record<string, unknown>) => [e.method, e.path, e.status, e.principalId, e.userAgent])).toEqual([
    ['GET', `/v1/projects/${project!.id}/activity`, 401, null, 'curl/8.5'],
    ['GET', `/v1/projects/${project!.id}/activity`, 200, 'admin', 'curl/8.5'],
  ])
})

test('the retention is a cluster admin setting, and pruning keeps only that many days', async () => {
  expect(await (await call('GET', '/v1/cluster/access-log/settings')).json()).toEqual({ retentionDays: 30 })
  expect((await call('PUT', '/v1/cluster/access-log/settings', { body: { retentionDays: 7 } })).status).toBe(200)
  await db.insert(accessLog).values({ method: 'GET', path: '/v1/old', status: 200, createdAt: new Date(Date.now() - 8 * 86_400_000) })
  await pruneAccessLog()
  expect(await db.select().from(accessLog).where(eq(accessLog.path, '/v1/old'))).toEqual([])
  expect((await db.select().from(accessLog)).length).toBeGreaterThan(0)
})

test('only cluster admins read it', async () => {
  expect((await call('GET', '/v1/cluster/access-log', { token: 'wrong-token-wrong-token' })).status).toBe(401)
})
