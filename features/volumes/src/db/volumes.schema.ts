import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const volumeFormats = ['block', 'filesystem'] as const
export const volumeStatuses = ['creating', 'available', 'attaching', 'in-use', 'detaching', 'updating', 'deleting', 'error'] as const

/**
 * A volume: an Incus custom volume of content type `format` (`block` by default) named by its ID, in storage pool `pool` on
 * node `nodeId`, so it attaches only to instances on that node.
 * `instanceId` is the instance it is attached to, as a disk device named by the volume's ID. `readLimit` and
 * `writeLimit` cap its IOPS (`500iops`) or throughput (`100MB`), set on that disk device.
 */
export const volumes = sqliteTable(
  'volumes',
  {
    id: id('vol'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    sizeGib: integer('size_gib').notNull(),
    format: text('format', { enum: volumeFormats }).notNull().default('block'), // the Incus content type: only a VM takes a block volume
    pool: text('pool').notNull().default('default'),
    nodeId: text('node_id').references(() => nodes.id), // null only for volumes made before placement existed
    status: text('status', { enum: volumeStatuses }).notNull().default('creating'),
    instanceId: text('instance_id'),
    readLimit: text('read_limit'),
    writeLimit: text('write_limit'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('volumes_project_name').on(t.projectId, t.name)],
)

export type Volume = typeof volumes.$inferSelect
