import { eq } from 'drizzle-orm'
import { afterAll, afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { safeFetch } from '@cloudhatch/feature-alarms'
import { runOne } from '@cloudhatch/jobs'
import { scheduleHandlers, schedulesFeature, type Target } from '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const base = `http://localhost/v1/projects/${project!.id}/schedules`
const call = (method: string, path = '', body?: unknown) =>
  schedulesFeature.handle(
    new Request(base + path, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

const calls: { method: string; body: string }[] = []
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    calls.push({ method: req.method, body: await req.text() })
    return new Response('pong', { status: calls.length > 1 ? 500 : 200 })
  },
})
afterAll(() => server.stop())
afterEach(() => vi.useRealTimers())

const execs: { projectId: string; target: Target }[] = []
const sent: { projectId: string; target: Target }[] = []
const handlers = scheduleHandlers({
  // The test server is on loopback, which the real guard refuses. The URL must be https in the API, so the
  // fake swaps it for the server's.
  fetch: (_url, init) => safeFetch(server.url.href, init, { isBlocked: (ip) => ip !== '127.0.0.1' }),
  exec: async (projectId, target) => {
    execs.push({ projectId, target })
    return { exitCode: target.command[0] === 'false' ? 1 : 0, output: 'done\n' }
  },
  send: async (projectId, target) => {
    sent.push({ projectId, target })
    return { sequence: 7 }
  },
})
// Moves the clock to `at` and makes the schedule's job the first one due, then runs it once with `using`.
const fireAt = async (id: string, at: string, using = handlers) => {
  vi.useFakeTimers({ now: new Date(at), toFake: ['Date'] })
  await db
    .update(jobs)
    .set({ runAt: new Date(0) })
    .where(eq(jobs.resourceId, id))
  return runOne(using, 'test')
}
const create = async (name: string, target: unknown, expression = '0 9 * * *', timeZone = 'Asia/Dhaka') => {
  vi.useFakeTimers({ now: new Date('2026-12-06T00:00:00Z'), toFake: ['Date'] })
  const res = await call('POST', '', { name, expression, timeZone, target })
  vi.useRealTimers()
  return res
}
const runs = async (id: string) => (await (await call('GET', `/${id}/runs`)).json()) as { status: string; detail: string; scheduledFor: string }[]

test('creates a schedule with its next run in its time zone, and refuses bad ones', async () => {
  const res = await create('ping', { type: 'https', url: 'https://example.com/hook', body: '{"a":1}' })
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({ name: 'ping', enabled: true, nextRunAt: '2026-12-06T03:00:00.000Z' })
  expect((await create('ping', { type: 'https', url: 'https://example.com' })).status).toBe(409)
  expect(await (await create('bad-cron', { type: 'https', url: 'https://example.com' }, '61 * * * *')).json()).toEqual({
    message: 'The minute field allows 0-59, not 61.',
  })
  expect((await create('bad-zone', { type: 'https', url: 'https://example.com' }, '0 9 * * *', 'Mars/Base')).status).toBe(400)
  expect((await create('plain-http', { type: 'https', url: 'http://example.com' })).status).toBe(422)
  expect((await call('GET', '/sch-0000000000000000')).status).toBe(404)
})

test('an HTTPS target is called through the SSRF guard, and each run is recorded', async () => {
  const [{ id }] = (await (await call('GET')).json()) as { id: string }[]
  expect(await fireAt(id, '2026-12-06T03:00:00Z')).toBe(true)
  expect(calls[0]).toEqual({ method: 'POST', body: '{"a":1}' })
  expect(await fireAt(id, '2026-12-07T03:00:00Z')).toBe(true)
  expect(await runs(id)).toMatchObject([
    { status: 'failed', detail: 'HTTP 500: pong', scheduledFor: '2026-12-07T03:00:00.000Z' },
    { status: 'succeeded', detail: 'HTTP 200: pong', scheduledFor: '2026-12-06T03:00:00.000Z' },
  ])
  expect((await (await call('GET', `/${id}`)).json()).nextRunAt).toBe('2026-12-08T03:00:00.000Z')
  // The real guard refuses a private address.
  const real = scheduleHandlers({})
  await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.resourceId, id))
  await call('PATCH', `/${id}`, { target: { type: 'https', url: 'https://127.0.0.1/' } })
  await fireAt(id, '2027-01-01T00:00:00Z', scheduleHandlers({}))
  expect((await runs(id))[0]).toMatchObject({ status: 'failed', detail: expect.stringContaining('private or reserved') })
})

test('an instance target runs the command, and a failing one is a failed run', async () => {
  const { id } = await (await create('backup', { type: 'instance', instanceId: 'i-1', command: ['false'] }, '*/5 * * * *', 'UTC')).json()
  await fireAt(id, '2026-12-06T00:05:00Z')
  expect(execs[0]).toEqual({ projectId: project!.id, target: { type: 'instance', instanceId: 'i-1', command: ['false'] } })
  expect((await runs(id))[0]).toMatchObject({ status: 'failed', detail: 'Exit code 1: done\n' })
})

test('the real instance target refuses an instance that is not in the project', async () => {
  const { id } = await (await create('missing', { type: 'instance', instanceId: 'i-nope', command: ['true'] }, '*/5 * * * *', 'UTC')).json()
  await fireAt(id, '2026-12-06T00:05:00Z', scheduleHandlers({}))
  expect((await runs(id))[0]).toMatchObject({ status: 'failed', detail: 'There is no instance i-nope in this project.' })
})

test('a queue target sends the message', async () => {
  const target = { type: 'queue', serviceId: 'svc-1', queue: 'emails', body: 'hello' }
  const { id } = await (await create('nightly', target, '0 0 * * *', 'UTC')).json()
  await fireAt(id, '2026-12-07T00:00:00Z')
  expect(sent).toEqual([{ projectId: project!.id, target }])
  expect((await runs(id))[0]).toMatchObject({ status: 'succeeded', detail: 'Sent as message 7 to emails' })
})

test('turning a schedule off ends its job, turning it on again starts one job, and deleting it ends it', async () => {
  const { id } = await (await create('toggle', { type: 'queue', serviceId: 's', queue: 'q', body: 'x' }, '0 0 * * *', 'UTC')).json()
  expect((await call('PATCH', `/${id}`, { enabled: false })).status).toBe(200)
  await fireAt(id, '2026-12-07T00:00:00Z')
  const jobsOf = () => db.select().from(jobs).where(eq(jobs.resourceId, id))
  expect((await jobsOf()).map((j) => j.status)).toEqual(['done'])
  await call('PATCH', `/${id}`, { enabled: true })
  await call('PATCH', `/${id}`, { expression: '0 1 * * *' })
  expect((await jobsOf()).filter((j) => j.status === 'queued')).toHaveLength(1)
  expect((await call('PATCH', `/${id}`, { expression: 'nope' })).status).toBe(400)
  expect((await call('DELETE', `/${id}`)).status).toBe(204)
  await fireAt(id, '2027-01-01T00:00:00Z')
  expect((await jobsOf()).every((j) => j.status === 'done')).toBe(true)
  expect((await call('GET', `/${id}/runs`)).status).toBe(404)
})
