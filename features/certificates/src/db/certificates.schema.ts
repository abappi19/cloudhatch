import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const certificateStatuses = ['pending', 'issued', 'failed'] as const

/**
 * A project's TLS certificate for one or more names: requested from Let's Encrypt (and renewed before it
 * ends) or imported. Its key is sealed with feature-iam's master key and never sent back by the API.
 */
export const certificates = sqliteTable(
  'certificates',
  {
    id: id('cert'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    domains: text('domains', { mode: 'json' }).$type<string[]>().notNull(),
    source: text('source', { enum: ['acme', 'imported'] }).notNull(),
    status: text('status', { enum: certificateStatuses }).notNull().default('pending'),
    certificate: text('certificate'), // PEM, the leaf first, then its chain
    privateKey: text('private_key'), // sealed
    expiresAt: time('expires_at'),
    error: text('error'), // why the last request failed
    createdAt: createdAt(),
  },
  (t) => [index('certificates_project').on(t.projectId)],
)
