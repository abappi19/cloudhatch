import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const serviceStatuses = ['creating', 'available', 'starting', 'stopping', 'stopped', 'resizing', 'restoring', 'deleting', 'deleted', 'failed'] as const

/**
 * A managed service: one engine of @cloudhatch/managed run in an Incus instance named after its ID. Its
 * admin password is sealed with feature-iam's master key and only read back by the reveal endpoint and the
 * jobs. A deleted service stays, as `deleted`, so its backups keep their owner; its name is free again.
 */
export const managedServices = sqliteTable(
  'managed_services',
  {
    id: id('ms'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    engine: text('engine').notNull(),
    version: text('version').notNull(),
    size: text('size').notNull(),
    storageGb: integer('storage_gb').notNull(),
    subnetId: text('subnet_id').notNull(),
    status: text('status', { enum: serviceStatuses }).notNull().default('creating'),
    endpoint: text('endpoint'), // the instance's private IP in its subnet, once it has one
    username: text('username').notNull(),
    password: text('password').notNull(), // sealed
    linkedId: text('linked_id'), // the service this one keeps its data in (Umami's PostgreSQL)
    nodeId: text('node_id').references(() => nodes.id), // set when the create job places it
    keepBackups: integer('keep_backups').notNull().default(7), // the newest scheduled backups kept
    keepDays: integer('keep_days'), // and those younger than this many days, when set
    // A registry published on the edge over HTTPS: its hostname, and the certificate ACME issued for it.
    hostname: text('hostname'),
    certificate: text('certificate'),
    privateKey: text('private_key'), // sealed
    certificateExpiresAt: time('certificate_expires_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('managed_services_project_name')
      .on(t.projectId, t.name)
      .where(sql`status != 'deleted'`),
  ],
)

export const backupTriggers = ['scheduled', 'manual', 'final'] as const

/** A backup of a managed service, stored in object storage under `key` once it was written. */
export const managedBackups = sqliteTable(
  'managed_backups',
  {
    id: id('bk'),
    serviceId: text('service_id')
      .notNull()
      .references(() => managedServices.id),
    key: text('key').notNull().unique(),
    sizeBytes: integer('size_bytes').notNull(),
    trigger: text('trigger', { enum: backupTriggers }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('managed_backups_service').on(t.serviceId)],
)

/** A website counted by the project's Umami service, as Umami's website `websiteId`. */
export const analyticsSites = sqliteTable('analytics_sites', {
  id: id('site'),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  serviceId: text('service_id')
    .notNull()
    .references(() => managedServices.id),
  name: text('name').notNull(),
  domain: text('domain').notNull(),
  websiteId: text('website_id').notNull(),
  createdAt: createdAt(),
})
