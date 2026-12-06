import { desc, eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { safeFetch } from '@cloudhatch/feature-alarms'
import { findInstance } from '@cloudhatch/feature-instances'
import { queueSubject, runInInstance, sendMessage } from '@cloudhatch/feature-managed-services'
import { incusFor } from '@cloudhatch/feature-nodes'
import type { Handlers } from '@cloudhatch/jobs'
import { type Schedule, schedules, scheduleRuns, type Target } from '../db/schedules.schema'
import { nextRun, parseCron } from '../utils/cron.util'

/** How each kind of target is reached; tests pass fakes. */
export type TargetDeps = {
  fetch: typeof safeFetch
  exec: (projectId: string, target: Extract<Target, { type: 'instance' }>) => Promise<{ exitCode: number; output: string }>
  send: (projectId: string, target: Extract<Target, { type: 'queue' }>) => Promise<{ sequence: number }>
}

const DETAIL_MAX = 2000
const KEEP_RUNS = 100

const execInInstance: TargetDeps['exec'] = async (projectId, { instanceId, command }) => {
  const instance = await findInstance(projectId, instanceId)
  if (!instance) throw new Error(`There is no instance ${instanceId} in this project.`)
  if (instance.state !== 'running' || !instance.nodeId) throw new Error(`Instance ${instanceId} is ${instance.state}, not running.`)
  const { exitCode, output } = await runInInstance(incusFor(projectId, instance.nodeId), instance.id, { command })
  return { exitCode, output: await output.text() }
}

const defaults: TargetDeps = {
  fetch: safeFetch,
  exec: execInInstance,
  send: (projectId, { serviceId, queue, body }) => sendMessage(projectId, serviceId, queueSubject(queue), body),
}

/** Fires the target once. Returns whether it succeeded and what it answered. */
async function fire(schedule: Schedule, deps: TargetDeps): Promise<{ ok: boolean; detail: string }> {
  const target = schedule.target
  try {
    if (target.type === 'https') {
      const headers: Record<string, string> = target.body === undefined ? {} : { 'content-type': 'application/json' }
      const res = await deps.fetch(target.url, { method: target.method ?? 'POST', headers, body: target.body })
      return { ok: res.ok, detail: `HTTP ${res.status}: ${res.text}` }
    }
    if (target.type === 'instance') {
      const { exitCode, output } = await deps.exec(schedule.projectId, target)
      return { ok: exitCode === 0, detail: `Exit code ${exitCode}: ${output}` }
    }
    const { sequence } = await deps.send(schedule.projectId, target)
    return { ok: true, detail: `Sent as message ${sequence} to ${target.queue}` }
  } catch (error) {
    return { ok: false, detail: (error as Error).message }
  }
}

/**
 * The `schedule.run` job: waits for the schedule's next run, fires its target, records the run, and waits
 * for the one after, until the schedule is deleted or turned off. A run missed while the control plane was
 * down fires once when it's back. Delivery is at least once: a crash while firing fires again.
 */
export const scheduleHandlers = (deps: Partial<TargetDeps> = {}): Handlers => ({
  'schedule.run': async (job) => {
    const schedule = await db.select().from(schedules).where(eq(schedules.id, job.resourceId)).get()
    if (!schedule?.enabled) return { done: true }
    const now = new Date()
    if (schedule.nextRunAt && schedule.nextRunAt > now) return { next: 'start', delayMs: schedule.nextRunAt.getTime() - now.getTime() }
    const { ok, detail } = await fire(schedule, { ...defaults, ...deps })
    await db.insert(scheduleRuns).values({
      scheduleId: schedule.id,
      scheduledFor: schedule.nextRunAt ?? now,
      startedAt: now,
      finishedAt: new Date(),
      status: ok ? 'succeeded' : 'failed',
      detail: detail.slice(0, DETAIL_MAX),
    })
    // Keeps the newest KEEP_RUNS runs.
    const older = await db
      .select({ id: scheduleRuns.id })
      .from(scheduleRuns)
      .where(eq(scheduleRuns.scheduleId, schedule.id))
      .orderBy(desc(scheduleRuns.startedAt))
      .limit(KEEP_RUNS)
      .offset(KEEP_RUNS)
    if (older.length)
      await db.delete(scheduleRuns).where(
        inArray(
          scheduleRuns.id,
          older.map((r) => r.id),
        ),
      )
    const next = nextRun(parseCron(schedule.expression), schedule.timeZone, new Date())
    await db
      .update(schedules)
      .set({ nextRunAt: next ?? null })
      .where(eq(schedules.id, schedule.id))
    return next ? { next: 'start', delayMs: Math.max(0, next.getTime() - Date.now()) } : { done: true }
  },
})
