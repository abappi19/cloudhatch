import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, time } from '@cloudhatch/db/schema/columns.schema'

/** The internal CA: one row. Its key is sealed with feature-iam's master key. */
export const pkiCa = sqliteTable('pki_ca', {
  id: integer('id').primaryKey(), // always 1
  certificate: text('certificate').notNull(), // PEM
  privateKey: text('private_key').notNull(), // PKCS#8 PEM, sealed
  createdAt: createdAt(),
})

/** Every client certificate the CA issued to a node agent, so a removed node's can be revoked. */
export const nodeCertificates = sqliteTable('node_certificates', {
  serial: text('serial').primaryKey(), // hex
  nodeId: text('node_id').notNull(), // no foreign key: a node's certificates outlive its row, as a record
  expiresAt: time('expires_at').notNull(),
  revokedAt: time('revoked_at'),
  createdAt: createdAt(),
})
