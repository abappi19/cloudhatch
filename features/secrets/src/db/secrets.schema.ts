import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

/** A named secret in a project. Its values are its versions; the newest is what a read gets unless asked. */
export const secrets = sqliteTable(
  'secrets',
  {
    id: id('sec'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    description: text('description'),
    latestVersion: integer('latest_version').notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('secrets_project_name').on(t.projectId, t.name)],
)

/** One value of a secret, sealed with feature-iam's master key. Versions count up from 1 and are never changed. */
export const secretVersions = sqliteTable(
  'secret_versions',
  {
    secretId: text('secret_id')
      .notNull()
      .references(() => secrets.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    value: text('value').notNull(), // sealed
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.secretId, t.version] }), index('secret_versions_secret').on(t.secretId)],
)
