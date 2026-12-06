import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const snapshotStatuses = ['creating', 'available', 'restoring', 'deleting', 'error'] as const

/**
 * A snapshot of a block volume: an Incus snapshot of its custom volume, named by the snapshot's ID. It
 * lives in the volume's storage pool, so deleting the volume deletes its snapshots.
 */
export const snapshots = sqliteTable(
  'snapshots',
  {
    id: id('snap'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    // ponytail: no foreign key, since drizzle-kit can't load another feature's table (its package pulls in
    // bun:sqlite). Reads join volumes, so a deleted volume's snapshots, gone from Incus with it, drop out.
    volumeId: text('volume_id').notNull(),
    name: text('name').notNull(),
    sizeGib: integer('size_gib').notNull(), // the volume's size when it was taken
    status: text('status', { enum: snapshotStatuses }).notNull().default('creating'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('snapshots_volume_name').on(t.volumeId, t.name)],
)

export type Snapshot = typeof snapshots.$inferSelect
