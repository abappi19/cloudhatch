import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { time } from '@cloudhatch/db/schema/columns.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'

/**
 * Each node's place in the WireGuard overlay: its public key (the private key never leaves the node), the
 * endpoint others dial, whether that endpoint is reachable from outside, and its overlay address.
 */
export const overlayPeers = sqliteTable('overlay_peers', {
  nodeId: text('node_id')
    .primaryKey()
    .references(() => nodes.id, { onDelete: 'cascade' }),
  publicKey: text('public_key').notNull(),
  endpoint: text('endpoint'),
  public: integer('public', { mode: 'boolean' }).notNull(),
  address: text('address').notNull().unique(),
  updatedAt: time('updated_at')
    .notNull()
    .$defaultFn(() => new Date()),
})
