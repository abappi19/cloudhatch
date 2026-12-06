import { eq } from 'drizzle-orm'
import { afterAll, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import type { MetricQuery } from '@cloudhatch/feature-metrics'
import { runOne } from '@cloudhatch/jobs'
import { alarmHandlers, alarmsFeature, safeFetch } from '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const base = `http://localhost/v1/projects/${project!.id}/alarms`
const call = (method: string, path = '', body?: unknown) =>
  alarmsFeature.handle(
    new Request(base + path, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

const hooks: Record<string, unknown>[] = []
const webhook = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    hooks.push(await req.json())
    return new Response()
  },
})
afterAll(() => webhook.stop())

// The metric source: what each query returns, and the queries made.
let values: number[] = []
const queries: MetricQuery[] = []
const handlers = alarmHandlers({
  query: async (query) => {
    queries.push(query)
    return values.map((value, i) => ({ time: new Date(i), value }))
  },
  // The webhook server is on loopback, which the real guard refuses.
  send: (url, init) => safeFetch(url, init, { isBlocked: (ip) => ip !== '127.0.0.1' }),
})
// Makes the alarm's waiting job due now, then runs it.
const tick = async (id: string) => {
  await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.resourceId, id))
  return runOne(handlers, 'test')
}
const states = async (id: string) => (await db.select().from(activity).where(eq(activity.resourceId, id)).orderBy(activity.id)).map((a) => a.action)

const rule = { name: 'cpu-high', resourceId: 'i-1', metric: 'cpu', comparison: '>', threshold: 80, evaluationPeriods: 2, webhookUrl: webhook.url.href }

test('creates an alarm, refuses a name in use and a bad metric', async () => {
  const res = await call('POST', '', rule)
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({ name: 'cpu-high', state: 'INSUFFICIENT_DATA', periodSeconds: 60 })
  expect((await call('POST', '', rule)).status).toBe(409)
  expect((await call('POST', '', { ...rule, name: 'x', metric: 'load' })).status).toBe(422)
  expect((await call('GET')).status).toBe(200)
})

test('the job moves the alarm between states, logs each change and calls the webhook', async () => {
  const [{ id }] = (await (await call('GET')).json()) as { id: string }[]
  values = [90, 95]
  expect(await tick(id)).toBe(true)
  expect(queries[0]).toMatchObject({ projectId: project!.id, resourceId: 'i-1', metric: 'cpu', stepSeconds: 60 })
  expect((await (await call('GET', `/${id}`)).json()).state).toBe('ALARM')
  expect(hooks[0]).toMatchObject({ alarmId: id, state: 'ALARM', previousState: 'INSUFFICIENT_DATA' })

  await tick(id) // still breaching: no new change, no new call
  expect(hooks).toHaveLength(1)

  values = [95, 10]
  await tick(id)
  expect((await (await call('GET', `/${id}`)).json()).state).toBe('OK')
  expect(await states(id)).toEqual(['alarm.create', 'alarm.state.alarm', 'alarm.state.ok'])
  const [job] = await db.select().from(jobs).where(eq(jobs.resourceId, id))
  expect(job).toMatchObject({ status: 'queued', kind: 'alarm.evaluate' })
})

test('a deleted alarm ends its job', async () => {
  const [{ id }] = (await (await call('GET')).json()) as { id: string }[]
  expect((await call('DELETE', `/${id}`)).status).toBe(204)
  expect((await call('GET', `/${id}`)).status).toBe(404)
  await tick(id)
  const [job] = await db.select().from(jobs).where(eq(jobs.resourceId, id))
  expect(job!.status).toBe('done')
})

test('an unknown project is refused', async () => {
  const res = await alarmsFeature.handle(new Request('http://localhost/v1/projects/prj-nope/alarms', { headers: { authorization: 'Bearer test-admin-token' } }))
  expect(res.status).toBe(404)
})
