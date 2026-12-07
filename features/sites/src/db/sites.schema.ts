import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const siteStatuses = ['unverified', 'provisioning', 'available', 'deleting', 'error'] as const

/**
 * A static website: `hostname` served from the objects under `prefix` in a public bucket, through the edge
 * nodes' HAProxy with a cache. `cacheGeneration` names the cache; a purge moves it on, which starts an
 * empty one. The hostname is served once it is verified (`verifiedAt`); `privateKey` is sealed.
 */
export const sites = sqliteTable('sites', {
  id: id('site'),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  // No foreign key: drizzle-kit can't load another feature's table. The site's routes check the bucket.
  bucketId: text('bucket_id').notNull(),
  prefix: text('prefix').notNull().default(''),
  hostname: text('hostname').notNull().unique(),
  indexDocument: text('index_document').notNull().default('index.html'),
  errorDocument: text('error_document'),
  spa: integer('spa', { mode: 'boolean' }).notNull().default(false),
  cacheMb: integer('cache_mb').notNull().default(64),
  cacheTtlSeconds: integer('cache_ttl_seconds').notNull().default(300),
  cacheGeneration: integer('cache_generation').notNull().default(0),
  verifyToken: text('verify_token').notNull(),
  verifiedAt: time('verified_at'),
  certificate: text('certificate'),
  privateKey: text('private_key'),
  certificateExpiresAt: time('certificate_expires_at'),
  status: text('status', { enum: siteStatuses }).notNull().default('unverified'),
  createdAt: createdAt(),
})

export type Site = typeof sites.$inferSelect
