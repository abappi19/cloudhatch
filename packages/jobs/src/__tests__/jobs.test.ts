import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { claim, enqueue, LEASE_MS, runOne, type Handlers, type Step } from '../index'

// Each test starts with no jobs, so one test's leftovers never become due in the next.
beforeEach(async () => {
  await db.delete(activity)
  await db.delete(jobs)
})
afterEach(() => vi.useRealTimers())

const START = Date.UTC(2026, 0, 1)
const at = (ms: number) => vi.setSystemTime(new Date(START + ms))
const read = async (id: string) => (await db.select().from(jobs).where(eq(jobs.id, id)))[0]!
const log = (id: string) => db.select().from(activity).where(eq(activity.jobId, id))
const job = (resourceId: string, kind = 'test.run') => enqueue({ kind, resourceType: 'test', resourceId })

test('claim takes the oldest due job once, one per resource, and none that is not due yet', async () => {
  at(0)
  const first = await job('r-claim-1')
  at(1)
  await job('r-claim-1')
  at(2)
  const other = await job('r-claim-2')
  await enqueue({ kind: 'test.run', resourceType: 'test', resourceId: 'r-claim-3', runAt: new Date(Date.now() + 60_000) })

  expect((await claim('a'))?.id).toBe(first.id)
  // The second job on r-claim-1 waits while the first runs; the later one is not due.
  expect((await claim('b'))?.id).toBe(other.id)
  expect(await claim('c')).toBeUndefined()
  expect(await read(first.id)).toMatchObject({ status: 'running', worker: 'a' })
})

test('a failing step is retried with backoff, then the job fails and is logged', async () => {
  at(0)
  const queued = await enqueue({ kind: 'test.flaky', resourceType: 'test', resourceId: 'r-retry', maxAttempts: 2 })
  const handlers: Handlers = { 'test.flaky': () => Promise.reject(new Error('Incus said no')) }

  expect(await runOne(handlers, 'a')).toBe(true)
  const retried = await read(queued.id)
  expect(retried).toMatchObject({ status: 'queued', attempts: 1, error: 'Incus said no', worker: null })
  expect(retried.runAt.getTime()).toBe(START + 2000)
  expect(await runOne(handlers, 'a')).toBe(false) // not due yet

  at(2000)
  expect(await runOne(handlers, 'a')).toBe(true)
  expect(await read(queued.id)).toMatchObject({ status: 'failed', attempts: 2 })
  expect(await log(queued.id)).toMatchObject([{ action: 'test.flaky.failed', actor: 'system', message: 'Incus said no' }])
})

test('a job whose worker died goes on from its saved step on another worker', async () => {
  at(0)
  const queued = await job('r-restart', 'test.steps')
  const calls: string[] = []
  let entered!: () => void
  const inTwo = new Promise<void>((resolve) => (entered = resolve))
  let hang!: (step: Step) => void
  // Worker a saves step `start`, then hangs in step `two`, as a worker that died would.
  const dying: Handlers = {
    'test.steps': (j) => {
      calls.push(`a:${j.step}`)
      if (j.step === 'start') return Promise.resolve({ next: 'two', state: { made: true } })
      entered()
      return new Promise((resolve) => (hang = resolve))
    },
  }
  const stuck = runOne(dying, 'a')
  await inTwo
  expect(await read(queued.id)).toMatchObject({ step: 'two', state: { made: true }, worker: 'a' })

  // Within the lease nobody else takes it; after it, worker b does, at step `two`.
  expect(await claim('x')).toBeUndefined()
  at(LEASE_MS + 1)
  const healthy: Handlers = {
    'test.steps': (j) => {
      calls.push(`b:${j.step}:${JSON.stringify(j.state)}`)
      return Promise.resolve({ done: true })
    },
  }
  expect(await runOne(healthy, 'b')).toBe(true)
  expect(await read(queued.id)).toMatchObject({ status: 'done', worker: null })

  // Worker a comes back: its save changes nothing, since the job is no longer its.
  hang({ next: 'three' })
  await stuck
  expect(await read(queued.id)).toMatchObject({ status: 'done', step: 'two' })
  expect(calls).toEqual(['a:start', 'a:two', 'b:two:{"made":true}'])
  expect(await log(queued.id)).toMatchObject([{ action: 'test.steps.done' }])
})

test("combining the features' handlers refuses a kind two of them claim", async () => {
  const { combineHandlers } = await import('../index')
  const done = () => Promise.resolve({ done: true } as const)
  expect(Object.keys(combineHandlers({ 'a.run': done }, { 'b.run': done }))).toEqual(['a.run', 'b.run'])
  expect(() => combineHandlers({ 'a.run': done }, { 'a.run': done })).toThrow('Two features handle the job kind a.run.')
})
