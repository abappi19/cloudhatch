import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const imageStatuses = ['pending', 'available', 'deleting', 'failed'] as const

/** An image made from one of the project's instances. Public images aren't rows: see public-images.const.ts. */
export const images = sqliteTable('images', {
  id: id('ami'),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  name: text('name').notNull(),
  description: text('description'),
  status: text('status', { enum: imageStatuses }).notNull().default('pending'),
  sourceInstanceId: text('source_instance_id').notNull(),
  // The node whose Incus holds the image, and the image there, once made.
  nodeId: text('node_id')
    .notNull()
    .references(() => nodes.id),
  fingerprint: text('fingerprint'),
  arch: text('arch'),
  vm: integer('vm', { mode: 'boolean' }).notNull(), // an image is either a VM's or a container's
  createdAt: createdAt(),
})
