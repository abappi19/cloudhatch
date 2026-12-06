import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from './columns.schema'

/** An organization: the top of the tree, owning projects and, later, users. */
export const orgs = sqliteTable('orgs', {
  id: id('org'),
  name: text('name').notNull().unique(),
  createdAt: createdAt(),
})

/** A project: where every resource lives, and what roles are granted on. */
export const projects = sqliteTable(
  'projects',
  {
    id: id('prj'),
    orgId: text('org_id')
      .notNull()
      .references(() => orgs.id),
    name: text('name').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('projects_org_name').on(t.orgId, t.name)],
)
