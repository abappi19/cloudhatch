import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { time } from '@cloudhatch/db/schema/columns.schema'
import { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'

/** The cluster's own settings: one row, made by the first-run setup. */
export const cluster = sqliteTable('cluster', {
  id: integer('id').primaryKey(), // always 1
  name: text('name'),
  // The roles chosen at setup for the machine the control plane runs on.
  roles: text('roles', { mode: 'json' }).$type<(typeof nodeRoles)[number][]>(),
  // The SHA-256 of the one-time setup token; null once setup is done.
  setupTokenHash: text('setup_token_hash'),
  setupAt: time('setup_at'),
})
