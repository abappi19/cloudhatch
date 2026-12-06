import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

/** A local user, or a project's service account. `admin` is a cluster admin, who may do anything; everyone else gets project roles. */
export const users = sqliteTable('users', {
  id: id('usr'),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(), // argon2id, from Bun.password
  admin: integer('admin', { mode: 'boolean' }).notNull().default(false),
  // Set for a service account: a principal for Terraform or CI that belongs to this one project, signs in
  // only with API tokens and access keys, and never with a password.
  projectId: text('project_id').references(() => projects.id),
  // The TOTP secret, sealed (seal.service.ts). Set when enrolment starts; `totpEnabled` once a code confirms it.
  totpSecret: text('totp_secret'),
  totpEnabled: integer('totp_enabled', { mode: 'boolean' }).notNull().default(false),
  totpLastStep: integer('totp_last_step'), // the last 30 s step a code was used for, so a code works once
  createdAt: createdAt(),
})

/** A sign-in session (the console's cookie) or an API token (`Authorization: Bearer`). Only the SHA-256 is kept. */
export const tokens = sqliteTable('tokens', {
  id: id('tok'),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['session', 'api'] }).notNull(),
  name: text('name'),
  hash: text('hash').notNull().unique(),
  expiresAt: time('expires_at'),
  createdAt: createdAt(),
})

/** An access key for SigV4 signers. The secret is sealed, never stored plain: SigV4 needs it back to check a signature. */
export const accessKeys = sqliteTable('access_keys', {
  id: text('id').primaryKey(), // the access key ID, CHAK + 16 characters, as AWS's AKIA… look
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name'),
  secret: text('secret').notNull(),
  createdAt: createdAt(),
})

export const roles = ['viewer', 'editor', 'admin'] as const
export type Role = (typeof roles)[number]

/** A user's role on a project. features/projects reads it through `can()`. */
export const projectMembers = sqliteTable(
  'project_members',
  {
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: roles }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
)
