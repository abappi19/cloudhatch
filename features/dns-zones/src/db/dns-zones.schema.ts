import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

/** A public zone the cluster's PowerDNS answers for. Names are unique across the cluster: one server serves them all. */
export const dnsZones = sqliteTable(
  'dns_zones',
  {
    id: id('zone'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull().unique(), // example.com, without the trailing dot
    status: text('status', { enum: ['pending', 'available', 'deleting'] })
      .notNull()
      .default('pending'),
    createdAt: createdAt(),
  },
  (t) => [index('dns_zones_project').on(t.projectId)],
)

/** A record set: every value of one type at one name in a zone. `values` are as given; the job turns them into PowerDNS's contents. */
export const dnsRecords = sqliteTable(
  'dns_records',
  {
    id: id('rrset'),
    zoneId: text('zone_id')
      .notNull()
      .references(() => dnsZones.id, { onDelete: 'cascade' }),
    name: text('name').notNull(), // `@` or relative to the zone: `www`, `_sip._tcp`
    type: text('type').notNull(),
    ttl: integer('ttl').notNull(),
    values: text('values', { mode: 'json' }).$type<string[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('dns_records_zone_name_type').on(t.zoneId, t.name, t.type)],
)
