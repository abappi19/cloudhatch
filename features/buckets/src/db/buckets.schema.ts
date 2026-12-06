import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const bucketStatuses = ['creating', 'available', 'updating', 'deleting', 'error'] as const
export const bucketAccess = ['read', 'read-write'] as const

export type CorsRule = { allowedOrigins: string[]; allowedMethods: string[]; allowedHeaders?: string[]; maxAgeSeconds?: number }

/**
 * An S3 bucket on the object store. Bucket names are one namespace for the whole cluster, as on S3.
 * `public` lets anyone read its objects; `cors` and `expireDays` (objects are deleted that many days after
 * they were written) are set on the bucket itself.
 */
export const buckets = sqliteTable('buckets', {
  id: id('bkt'),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  name: text('name').notNull().unique(),
  public: integer('public', { mode: 'boolean' }).notNull().default(false),
  cors: text('cors', { mode: 'json' }).$type<CorsRule[]>().notNull().default([]),
  expireDays: integer('expire_days'),
  status: text('status', { enum: bucketStatuses }).notNull().default('creating'),
  createdAt: createdAt(),
})

/** An access key's rights on a bucket. Each key with grants is one identity on the object store. */
export const bucketGrants = sqliteTable(
  'bucket_grants',
  {
    bucketId: text('bucket_id')
      .notNull()
      .references(() => buckets.id, { onDelete: 'cascade' }),
    accessKeyId: text('access_key_id').notNull(),
    access: text('access', { enum: bucketAccess }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.bucketId, t.accessKeyId] })],
)

export type Bucket = typeof buckets.$inferSelect
