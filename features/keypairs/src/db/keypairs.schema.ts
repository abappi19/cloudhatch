import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

/** An SSH public key instances in the project can be launched with. The private key is never stored. */
export const keyPairs = sqliteTable(
  'key_pairs',
  {
    id: id('key'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    type: text('type').notNull(), // ssh-ed25519, ssh-rsa, ecdsa-sha2-nistp256 …
    publicKey: text('public_key').notNull(), // one OpenSSH authorized_keys line
    fingerprint: text('fingerprint').notNull(), // SHA256:… as ssh-keygen -l prints it
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('key_pairs_project_name').on(t.projectId, t.name)],
)
