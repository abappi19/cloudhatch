import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const instanceKinds = ['vm', 'container'] as const
export const instanceStates = ['pending', 'running', 'stopping', 'stopped', 'rebooting', 'resizing', 'shutting-down', 'terminated', 'failed'] as const
export type InstanceState = (typeof instanceStates)[number]

/** A VM or container. Its Incus instance on `nodeId` is named by its ID. */
export const instances = sqliteTable(
  'instances',
  {
    id: id('i'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    kind: text('kind', { enum: instanceKinds }).notNull(),
    instanceType: text('instance_type').notNull(), // a name from @cloudhatch/feature-instance-types
    imageId: text('image_id').notNull(), // a public image's ID or the project's own img-…
    keyPairId: text('key_pair_id'), // the key it launched with; deleting the key pair leaves it
    userData: text('user_data'), // cloud-init user data
    subnetId: text('subnet_id'), // features/vpcs places it once networking lands
    securityGroupIds: text('security_group_ids', { mode: 'json' }).$type<string[]>().notNull().default([]), // on its NIC in subnetId
    rootDiskGb: integer('root_disk_gb'), // its root disk; null for one launched before this was saved, which has its type's
    nodeId: text('node_id').references(() => nodes.id), // set when the scheduler places it
    clientToken: text('client_token'), // the caller's token for a launch, so a retried launch makes no second instance
    state: text('state', { enum: instanceStates }).notNull().default('pending'),
    createdAt: createdAt(),
  },
  (t) => [
    index('instances_project').on(t.projectId),
    index('instances_node').on(t.nodeId),
    uniqueIndex('instances_client_token').on(t.projectId, t.clientToken),
  ],
)
