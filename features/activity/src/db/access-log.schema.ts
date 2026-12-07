import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt } from '@cloudhatch/db/schema/columns.schema'

/** Every API request: who made it, from where, and how it ended. Kept for the retention below, for cluster admins. */
export const accessLog = sqliteTable(
  'access_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    method: text('method').notNull(),
    path: text('path').notNull(),
    status: integer('status').notNull(),
    principalId: text('principal_id'), // undefined for requests that didn't sign in
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [index('access_log_created').on(t.createdAt)],
)

/** How many days the access log keeps; one row. */
export const accessLogSettings = sqliteTable('access_log_settings', {
  id: integer('id').primaryKey(),
  retentionDays: integer('retention_days').notNull(),
})
