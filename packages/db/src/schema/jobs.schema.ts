import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from './columns.schema'
import { projects } from './orgs.schema'

export const jobStatuses = ['queued', 'running', 'done', 'failed'] as const

/**
 * The job queue and each job's progress (@cloudhatch/jobs). A job changes one resource, one `step` at a
 * time; `state` is what the steps pass on. A running job whose `leaseUntil` has passed lost its worker and
 * can be claimed again, from the step it was on.
 */
export const jobs = sqliteTable(
  'jobs',
  {
    id: id('job'),
    kind: text('kind').notNull(), // instance.create, volume.attach and so on: the handler that runs it
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    projectId: text('project_id').references(() => projects.id),
    actor: text('actor').notNull().default('system'), // who asked, copied to the activity log
    status: text('status', { enum: jobStatuses }).notNull().default('queued'),
    step: text('step').notNull().default('start'),
    state: text('state', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    // Failures in a row of the current step; a step that succeeds sets it back to 0.
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    runAt: time('run_at')
      .notNull()
      .$defaultFn(() => new Date()),
    worker: text('worker'),
    leaseUntil: time('lease_until'),
    error: text('error'),
    createdAt: createdAt(),
    updatedAt: time('updated_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('jobs_claim').on(t.status, t.runAt), index('jobs_resource').on(t.resourceId, t.status)],
)
