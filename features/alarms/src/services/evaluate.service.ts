import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { queryMetric } from '@cloudhatch/feature-metrics'
import type { Handlers } from '@cloudhatch/jobs'
import { alarms } from '../db/alarms.schema'
import { evaluate } from '../utils/evaluate.util'
import { changeState } from './alarms.service'
import { safeFetch } from './safe-fetch.service'

/**
 * The `alarm.evaluate` job: reads the alarm's metric over its last periods, changes its state when the
 * values say so, and runs again a period later, until the alarm is deleted. `query` is the metrics source,
 * `send` what calls the webhook.
 */
export const alarmHandlers = ({ query = queryMetric, send = safeFetch }: { query?: typeof queryMetric; send?: typeof safeFetch } = {}): Handlers => ({
  'alarm.evaluate': async (job) => {
    const alarm = await db.select().from(alarms).where(eq(alarms.id, job.resourceId)).get()
    if (!alarm) return { done: true }
    const end = new Date()
    const start = new Date(end.getTime() - alarm.periodSeconds * alarm.evaluationPeriods * 1000)
    const points = await query({
      projectId: alarm.projectId,
      resourceId: alarm.resourceId,
      metric: alarm.metric,
      start,
      end,
      stepSeconds: alarm.periodSeconds,
    }).catch(() => [])
    const { state, reason } = evaluate(
      points.map((p) => p.value),
      alarm,
    )
    if (state !== alarm.state) await changeState(alarm, state, reason, send)
    return { next: 'start', delayMs: alarm.periodSeconds * 1000 }
  },
})
