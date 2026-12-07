import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { subnets } from './vpcs.schema'

export const elasticIpStatuses = ['allocated', 'associating', 'associated', 'disassociating'] as const

/**
 * A public address the project holds. While associated it is an Incus network forward on the subnet's
 * network, from `address` to `privateAddress`.
 */
export const elasticIps = sqliteTable('elastic_ips', {
  id: id('eipalloc'),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id),
  address: text('address').notNull().unique(),
  subnetId: text('subnet_id').references(() => subnets.id),
  privateAddress: text('private_address'),
  instanceId: text('instance_id'), // for display; the forward goes to privateAddress
  status: text('status', { enum: elasticIpStatuses }).notNull().default('allocated'),
  createdAt: createdAt(),
})
