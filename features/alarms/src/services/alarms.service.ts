import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { enqueue } from '@cloudhatch/jobs'
import { type Alarm, alarms } from '../db/alarms.schema'

export type NewAlarm = Pick<Alarm, 'name' | 'resourceId' | 'metric' | 'comparison' | 'threshold'> &
  Partial<Pick<Alarm, 'periodSeconds' | 'evaluationPeriods' | 'webhookUrl'>>

export const listAlarms = (projectId: string) => db.select().from(alarms).where(eq(alarms.projectId, projectId)).orderBy(alarms.name)

export const findAlarm = (projectId: string, id: string) =>
  db
    .select()
    .from(alarms)
    .where(and(eq(alarms.projectId, projectId), eq(alarms.id, id)))
    .get()

const log = (projectId: string, resourceId: string, action: string, actor: string, message?: string) =>
  recordActivity({ projectId, resourceType: 'alarm', resourceId, action, actor, message })

/** Saves the alarm and starts its evaluation job. Returns 'taken' when the project has the name. */
export async function createAlarm(projectId: string, alarm: NewAlarm, actor: string) {
  if (
    await db
      .select({ id: alarms.id })
      .from(alarms)
      .where(and(eq(alarms.projectId, projectId), eq(alarms.name, alarm.name)))
      .get()
  )
    return 'taken'
  const [saved] = await db
    .insert(alarms)
    .values({ ...alarm, projectId })
    .returning()
  await enqueue({ kind: 'alarm.evaluate', resourceType: 'alarm', resourceId: saved!.id, projectId, actor })
  await log(projectId, saved!.id, 'alarm.create', actor)
  return saved!
}

/** Deletes the alarm. Its evaluation job sees it gone on its next run and ends. */
export async function deleteAlarm(projectId: string, id: string, actor: string) {
  const [gone] = await db
    .delete(alarms)
    .where(and(eq(alarms.projectId, projectId), eq(alarms.id, id)))
    .returning()
  if (gone) await log(projectId, id, 'alarm.delete', actor)
  return gone
}

/** Saves a change of state, writes it to the activity log and calls the webhook, if any. */
export async function changeState(alarm: Alarm, state: Alarm['state'], reason: string) {
  const now = new Date()
  await db.update(alarms).set({ state, stateReason: reason, stateChangedAt: now }).where(eq(alarms.id, alarm.id))
  let message = reason
  if (alarm.webhookUrl) {
    const payload = {
      alarmId: alarm.id,
      name: alarm.name,
      projectId: alarm.projectId,
      resourceId: alarm.resourceId,
      metric: alarm.metric,
      state,
      previousState: alarm.state,
      reason,
      at: now,
    }
    // ponytail: one try, no retry; a missed webhook shows in the activity log. Queue retries if users need them.
    const sent = await fetch(alarm.webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    })
      .then((res) => (res.ok ? null : `answered ${res.status}`))
      .catch((error: Error) => error.message)
    if (sent) message += `. The webhook failed: ${sent}`
  }
  await log(alarm.projectId, alarm.id, `alarm.state.${state.toLowerCase()}`, 'system', message)
}
