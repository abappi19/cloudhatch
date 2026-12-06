import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import type { HealthCheck, Listener, Target } from '../types/load-balancer.type'

/** Targets in one VPC that load balancer listeners send traffic to. The autoscaler replaces `targets`. */
export const targetGroups = sqliteTable(
  'target_groups',
  {
    id: id('tg'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    vpcId: text('vpc_id').notNull(), // features/vpcs; no foreign key, since drizzle-kit can't load a feature's index
    name: text('name').notNull(),
    protocol: text('protocol', { enum: ['tcp', 'http'] }).notNull(),
    port: integer('port').notNull(),
    healthCheck: text('health_check', { mode: 'json' }).$type<HealthCheck>().notNull(),
    targets: text('targets', { mode: 'json' }).$type<Target[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('target_groups_project_name').on(t.projectId, t.name)],
)

/**
 * A load balancer on `address`. `engine` is what runs it: `ovn`, an Incus OVN load balancer on the
 * subnet's network (network load balancers in OVN mode), or `haproxy`, the shared HAProxy on the edge nodes.
 * `certificates` holds each HTTPS listener's PEM by port, and is never sent back by the API.
 */
export const loadBalancers = sqliteTable(
  'load_balancers',
  {
    id: id('lb'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    subnetId: text('subnet_id').notNull(), // as vpcId above
    name: text('name').notNull(),
    type: text('type', { enum: ['network', 'application'] }).notNull(),
    engine: text('engine', { enum: ['ovn', 'haproxy'] }).notNull(),
    address: text('address').notNull(),
    listeners: text('listeners', { mode: 'json' }).$type<Listener[]>().notNull(),
    // ponytail: stored as is until M8's sealed key store; seal them there.
    certificates: text('certificates', { mode: 'json' }).$type<Record<string, string>>().notNull(),
    status: text('status', { enum: ['pending', 'available', 'deleting'] })
      .notNull()
      .default('pending'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('load_balancers_project_name').on(t.projectId, t.name)],
)
