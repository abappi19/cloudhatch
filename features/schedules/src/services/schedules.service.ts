import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { recordActivity } from '@cloudhatch/feature-activity'
import { enqueue } from '@cloudhatch/jobs'
import { type Schedule, schedules, scheduleRuns, type Target } from '../db/schedules.schema'
import { checkTimeZone, nextRun, parseCron } from '../utils/cron.util'

export type NewSchedule = { name: string; expression: string; timeZone?: string; target: Target; enabled?: boolean }

export const listSchedules = (projectId: string) => db.select().from(schedules).where(eq(schedules.projectId, projectId)).orderBy(schedules.name)

export const findSchedule = (projectId: string, id: string) =>
  db
    .select()
    .from(schedules)
    .where(and(eq(schedules.projectId, projectId), eq(schedules.id, id)))
    .get()

/** The schedule's newest runs first, at most `limit`. */
export const listRuns = (scheduleId: string, limit = 100) =>
  db.select().from(scheduleRuns).where(eq(scheduleRuns.scheduleId, scheduleId)).orderBy(desc(scheduleRuns.startedAt)).limit(limit)

const log = (projectId: string, resourceId: string, action: string, actor: string) =>
  recordActivity({ projectId, resourceType: 'schedule', resourceId, action, actor })

/** When the schedule fires next after `after`. Throws with a message for the user on a bad expression or time zone. */
export function firstRun(expression: string, timeZone: string, after = new Date()) {
  checkTimeZone(timeZone)
  const next = nextRun(parseCron(expression), timeZone, after)
  if (!next) throw new Error(`${expression} never fires within five years.`)
  return next
}

/** Starts the schedule's job unless one is already waiting, so turning it off and on doesn't fire it twice. */
async function startJob(schedule: Schedule, actor: string) {
  const waiting = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.resourceId, schedule.id), eq(jobs.kind, 'schedule.run'), inArray(jobs.status, ['queued', 'running'])))
    .get()
  if (!waiting)
    await enqueue({
      kind: 'schedule.run',
      resourceType: 'schedule',
      resourceId: schedule.id,
      projectId: schedule.projectId,
      actor,
      runAt: schedule.nextRunAt ?? undefined,
    })
}

/** Saves the schedule and starts its job. Returns 'taken' when the project has the name. */
export async function createSchedule(projectId: string, input: NewSchedule, actor: string) {
  const timeZone = input.timeZone ?? 'UTC'
  const nextRunAt = firstRun(input.expression, timeZone)
  if (
    await db
      .select({ id: schedules.id })
      .from(schedules)
      .where(and(eq(schedules.projectId, projectId), eq(schedules.name, input.name)))
      .get()
  )
    return 'taken'
  const [saved] = await db
    .insert(schedules)
    .values({ ...input, timeZone, projectId, nextRunAt })
    .returning()
  if (saved!.enabled) await startJob(saved!, actor)
  await log(projectId, saved!.id, 'schedule.create', actor)
  return saved!
}

/** Changes the expression, time zone, target or whether it's on. Turning it on starts its job again. */
export async function updateSchedule(schedule: Schedule, change: Partial<Omit<NewSchedule, 'name'>>, actor: string) {
  const merged = { ...schedule, ...change }
  const nextRunAt = firstRun(merged.expression, merged.timeZone)
  const [saved] = await db
    .update(schedules)
    .set({ ...change, nextRunAt })
    .where(eq(schedules.id, schedule.id))
    .returning()
  if (saved!.enabled) await startJob(saved!, actor)
  await log(schedule.projectId, schedule.id, change.enabled === false ? 'schedule.disable' : 'schedule.update', actor)
  return saved!
}

/** Deletes the schedule and its runs. Its job sees it gone and ends. */
export async function deleteSchedule(projectId: string, id: string, actor: string) {
  const [gone] = await db
    .delete(schedules)
    .where(and(eq(schedules.projectId, projectId), eq(schedules.id, id)))
    .returning()
  if (gone) await log(projectId, id, 'schedule.delete', actor)
  return gone
}
