import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

/** What a schedule does when it fires. */
export type Target =
  | { type: 'https'; url: string; method?: 'GET' | 'POST'; body?: string }
  | { type: 'instance'; instanceId: string; command: string[] }
  | { type: 'queue'; serviceId: string; queue: string; body: string }

/** A cron expression on the wall clock of `timeZone` that fires `target`. Its `schedule.run` job waits for `nextRunAt`. */
export const schedules = sqliteTable(
  'schedules',
  {
    id: id('sch'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    expression: text('expression').notNull(),
    timeZone: text('time_zone').notNull().default('UTC'),
    target: text('target', { mode: 'json' }).$type<Target>().notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    nextRunAt: time('next_run_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('schedules_project_name').on(t.projectId, t.name)],
)

export const runStatuses = ['succeeded', 'failed'] as const

/** One firing of a schedule: when, whether its target took it, and what it answered. */
export const scheduleRuns = sqliteTable(
  'schedule_runs',
  {
    id: id('run'),
    scheduleId: text('schedule_id')
      .notNull()
      .references(() => schedules.id, { onDelete: 'cascade' }),
    scheduledFor: time('scheduled_for').notNull(),
    startedAt: time('started_at').notNull(),
    finishedAt: time('finished_at').notNull(),
    status: text('status', { enum: runStatuses }).notNull(),
    detail: text('detail').notNull(),
  },
  (t) => [index('schedule_runs_schedule').on(t.scheduleId, t.startedAt)],
)

export type Schedule = typeof schedules.$inferSelect
export type ScheduleRun = typeof scheduleRuns.$inferSelect
