import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt } from './columns.schema'
import { jobs } from './jobs.schema'
import { projects } from './orgs.schema'

/** What happened to each resource, newest last: the console's timeline and the audit log. */
export const activity = sqliteTable(
  'activity',
  {
    id: integer('id').primaryKey({ autoIncrement: true }), // the timeline's order
    projectId: text('project_id').references(() => projects.id),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    action: text('action').notNull(), // instance.create.done, instance.create.failed and so on
    actor: text('actor').notNull(), // who asked: a user, an access key, or `system`
    jobId: text('job_id').references(() => jobs.id),
    message: text('message'),
    ip: text('ip'), // where the request that made the change came from, when one did
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [index('activity_resource').on(t.resourceId, t.id)],
)
