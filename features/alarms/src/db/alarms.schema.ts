import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import type { Metric } from '@cloudhatch/feature-metrics'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const comparisons = ['>', '>=', '<', '<='] as const
export const alarmStates = ['OK', 'ALARM', 'INSUFFICIENT_DATA'] as const

/**
 * A threshold on one resource's metric: ALARM when every one of the last `evaluationPeriods` periods
 * breaches it, OK when not, INSUFFICIENT_DATA while fewer periods have data. A change of state calls the
 * webhook. Checked by an `alarm.evaluate` job once a period.
 */
export const alarms = sqliteTable(
  'alarms',
  {
    id: id('alm'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    resourceId: text('resource_id').notNull(),
    metric: text('metric').$type<Metric>().notNull(),
    comparison: text('comparison', { enum: comparisons }).notNull(),
    threshold: real('threshold').notNull(),
    periodSeconds: integer('period_seconds').notNull().default(60),
    evaluationPeriods: integer('evaluation_periods').notNull().default(1),
    webhookUrl: text('webhook_url'),
    state: text('state', { enum: alarmStates }).notNull().default('INSUFFICIENT_DATA'),
    stateReason: text('state_reason'),
    stateChangedAt: time('state_changed_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('alarms_project_name').on(t.projectId, t.name)],
)

export type Alarm = typeof alarms.$inferSelect
