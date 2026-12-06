import { and, eq } from 'drizzle-orm'
import { hostname } from 'node:os'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import type { Handlers, Job, Step } from '../types/job.type'
import { LEASE_MS, claim } from './claim.service'

/** Wait before retry n: 2 s, 4 s, 8 s … up to 5 minutes. */
const backoff = (attempt: number) => Math.min(1000 * 2 ** attempt, 300_000)

// Every save checks the job is still this worker's: one that lost its lease (and so its job, to another
// worker) changes nothing.
const mine = (job: Job) => and(eq(jobs.id, job.id), eq(jobs.worker, job.worker!), eq(jobs.status, 'running'))

const log = (job: Job, outcome: 'done' | 'failed', message?: string) =>
  db.insert(activity).values({
    projectId: job.projectId,
    resourceType: job.resourceType,
    resourceId: job.resourceId,
    action: `${job.kind}.${outcome}`,
    actor: job.actor,
    jobId: job.id,
    message,
  })

async function fail(job: Job, error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const attempts = job.attempts + 1
  const done = attempts >= job.maxAttempts
  const now = new Date()
  const [saved] = await db
    .update(jobs)
    .set(
      done
        ? { status: 'failed', attempts, error: message, worker: null, leaseUntil: null, updatedAt: now }
        : { status: 'queued', attempts, error: message, worker: null, leaseUntil: null, runAt: new Date(now.getTime() + backoff(attempts)), updatedAt: now },
    )
    .where(mine(job))
    .returning()
  if (saved && done) await log(job, 'failed', message)
}

/** Saves what a step returned. Returns the job to run the next step of now, if any. */
async function save(job: Job, step: Step) {
  const now = new Date()
  const state = step.state ?? job.state
  if ('done' in step) {
    const [saved] = await db
      .update(jobs)
      .set({ status: 'done', state, error: null, worker: null, leaseUntil: null, updatedAt: now })
      .where(mine(job))
      .returning()
    if (saved) await log(job, 'done')
    return undefined
  }
  const later = step.delayMs
    ? { status: 'queued' as const, runAt: new Date(now.getTime() + step.delayMs), worker: null, leaseUntil: null }
    : { leaseUntil: new Date(now.getTime() + LEASE_MS) }
  const [saved] = await db
    .update(jobs)
    .set({ step: step.next, state, attempts: 0, error: null, updatedAt: now, ...later })
    .where(mine(job))
    .returning()
  return step.delayMs ? undefined : saved
}

/** Claims one due job and runs its steps until it is done, waits, fails or is lost. Returns false when none was due. */
export async function runOne(handlers: Handlers, worker: string) {
  let job: Job | undefined = await claim(worker)
  if (!job) return false
  while (job) {
    const handler = handlers[job.kind]
    if (!handler) {
      await fail({ ...job, attempts: job.maxAttempts }, new Error(`No handler for job kind ${job.kind}`))
      break
    }
    let step: Step
    try {
      step = await handler(job)
    } catch (error) {
      await fail(job, error)
      break
    }
    job = await save(job, step)
  }
  return true
}

/** Runs due jobs one after another until `signal` aborts, checking for new ones every `pollMs` when idle. */
export async function runWorker(
  handlers: Handlers,
  { signal, pollMs = 1000, worker = `${hostname()}-${process.pid}` }: { signal?: AbortSignal; pollMs?: number; worker?: string } = {},
) {
  while (!signal?.aborted) {
    const ran = await runOne(handlers, worker).catch((error) => {
      console.error('Running a job failed:', error)
      return false
    })
    if (!ran) await Bun.sleep(pollMs)
  }
}
