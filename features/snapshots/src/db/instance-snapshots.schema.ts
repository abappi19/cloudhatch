import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { snapshotStatuses } from './snapshots.schema'

/**
 * A snapshot of an instance: an Incus instance snapshot named by its ID, holding the instance's disk, config
 * and devices. It goes with the instance when the instance is terminated.
 */
export const instanceSnapshots = sqliteTable(
  'instance_snapshots',
  {
    id: id('isnap'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    // No foreign key, as with volumes: drizzle-kit can't load another feature's table. Reads join instances.
    instanceId: text('instance_id').notNull(),
    name: text('name').notNull(),
    status: text('status', { enum: snapshotStatuses }).notNull().default('creating'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('instance_snapshots_instance_name').on(t.instanceId, t.name)],
)

export type InstanceSnapshot = typeof instanceSnapshots.$inferSelect
