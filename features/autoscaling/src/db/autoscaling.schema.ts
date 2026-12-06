import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import type { Metric } from '@cloudhatch/feature-metrics'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import type { LaunchTemplate } from '../types/compute.type'

export const groupStatuses = ['active', 'deleting'] as const

/**
 * An auto-scaling group: instances launched from one template, kept between `minSize` and `maxSize`, with
 * `desiredCapacity` following the target-tracking policy (keep `targetMetric` near `targetValue`). An
 * `autoscaling.scale` job runs it every minute.
 */
export const autoscalingGroups = sqliteTable(
  'autoscaling_groups',
  {
    id: id('asg'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    launchTemplate: text('launch_template', { mode: 'json' }).$type<LaunchTemplate>().notNull(),
    minSize: integer('min_size').notNull(),
    maxSize: integer('max_size').notNull(),
    desiredCapacity: integer('desired_capacity').notNull(),
    targetMetric: text('target_metric').$type<Metric>().notNull().default('cpu'),
    targetValue: real('target_value').notNull(),
    scaleOutCooldownSeconds: integer('scale_out_cooldown_seconds').notNull().default(60),
    scaleInCooldownSeconds: integer('scale_in_cooldown_seconds').notNull().default(300),
    healthCheckGraceSeconds: integer('health_check_grace_seconds').notNull().default(300),
    targetGroupId: text('target_group_id'), // a load balancer's target group the instances join once healthy
    status: text('status', { enum: groupStatuses }).notNull().default('active'),
    lastScaledAt: time('last_scaled_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('autoscaling_groups_project_name').on(t.projectId, t.name)],
)

/**
 * An instance a group launched. Its ID is the launch token, so a launch run twice gives one instance.
 * `pending` until it is running past the group's health-check grace, then `in_service`: registered in
 * the target group and counted in the metric.
 */
export const autoscalingInstances = sqliteTable('autoscaling_instances', {
  id: id('asi'),
  groupId: text('group_id')
    .notNull()
    .references(() => autoscalingGroups.id, { onDelete: 'cascade' }),
  instanceId: text('instance_id'),
  status: text('status', { enum: ['pending', 'in_service'] })
    .notNull()
    .default('pending'),
  createdAt: createdAt(),
})

export type AutoscalingGroup = typeof autoscalingGroups.$inferSelect
