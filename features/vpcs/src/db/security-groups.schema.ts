import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import type { SecurityGroupRule } from '../types/security-group.type'
import { networkStatuses, vpcs } from './vpcs.schema'

/** A security group: one Incus network ACL, named by the group's ID, attached to instance NICs. */
export const securityGroups = sqliteTable(
  'security_groups',
  {
    id: id('sg'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    vpcId: text('vpc_id')
      .notNull()
      .references(() => vpcs.id),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    ingress: text('ingress', { mode: 'json' }).$type<SecurityGroupRule[]>().notNull(),
    egress: text('egress', { mode: 'json' }).$type<SecurityGroupRule[]>().notNull(),
    status: text('status', { enum: networkStatuses }).notNull().default('pending'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('security_groups_vpc_name').on(t.vpcId, t.name)],
)
