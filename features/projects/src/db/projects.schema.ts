import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const quotaResources = ['instances', 'vcpus', 'memoryMb', 'diskGb', 'buckets', 'publicIps'] as const
export type QuotaResource = (typeof quotaResources)[number]

/** A project's limit on one resource and how much of it is in use. A null limit is no limit. */
export const projectQuotas = sqliteTable(
  'project_quotas',
  {
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    resource: text('resource', { enum: quotaResources }).notNull(),
    limit: integer('limit'),
    used: integer('used').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.resource] })],
)
