import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'

/** One-time tokens a machine joins the cluster with. Only the SHA-256 of the secret is kept. */
export const joinTokens = sqliteTable('join_tokens', {
  id: id('jt'),
  secretHash: text('secret_hash').notNull().unique(),
  roles: text('roles', { mode: 'json' }).$type<(typeof nodeRoles)[number][]>().notNull(),
  createdBy: text('created_by').notNull(),
  expiresAt: time('expires_at').notNull(),
  usedAt: time('used_at'),
  usedBy: text('used_by'), // the node that joined with it
  createdAt: createdAt(),
})
