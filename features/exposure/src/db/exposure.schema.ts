import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { time } from '@cloudhatch/db/schema/columns.schema'

/** How the console is served on the internet: one row. Keys are sealed with feature-iam's master key. */
export const exposure = sqliteTable('exposure', {
  id: integer('id').primaryKey(), // always 1
  domain: text('domain'), // the console's public name, which the certificate is for
  email: text('email'), // the ACME account's contact, for expiry notices
  // Exposed publicly: cluster admins must use TOTP and the admin token from the environment is refused.
  public: integer('public', { mode: 'boolean' }).notNull().default(false),
  accountKey: text('account_key'), // the ACME account's private key, sealed
  certificate: text('certificate'), // PEM chain
  privateKey: text('private_key'), // the certificate's key, sealed
  certificateExpiresAt: time('certificate_expires_at'),
})
