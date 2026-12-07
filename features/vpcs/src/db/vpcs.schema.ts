import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const networkModes = ['lite', 'ovn'] as const
export const networkStatuses = ['pending', 'available', 'deleting'] as const

/**
 * A VPC: a private address range that its subnets are cut from. `mode` is how its subnets are built:
 * `lite` as Incus bridges on one node, `ovn` as Incus OVN networks across several. A VPC has nothing in
 * Incus itself; each subnet is one Incus network.
 */
export const vpcs = sqliteTable(
  'vpcs',
  {
    id: id('vpc'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    cidrBlock: text('cidr').notNull(),
    mode: text('mode', { enum: networkModes }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('vpcs_project_name').on(t.projectId, t.name)],
)

/** A subnet of a VPC: one Incus network. `nat` gives its instances outbound internet through the node. */
export const subnets = sqliteTable(
  'subnets',
  {
    id: id('subnet'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    vpcId: text('vpc_id')
      .notNull()
      .references(() => vpcs.id),
    name: text('name').notNull(),
    cidrBlock: text('cidr').notNull(),
    nat: integer('nat', { mode: 'boolean' }).notNull(),
    status: text('status', { enum: networkStatuses }).notNull().default('pending'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('subnets_vpc_name').on(t.vpcId, t.name), index('subnets_project').on(t.projectId)],
)
