import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const stackStatuses = ['applying', 'applied', 'rolling-back', 'rolled-back', 'deleting', 'failed'] as const

/** A stack: the template last applied, its parameters and outputs, and how the last apply or delete went. */
export const stacks = sqliteTable(
  'stacks',
  {
    id: id('stk'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    template: text('template').notNull(),
    parameters: text('parameters', { mode: 'json' }).$type<Record<string, string | number | boolean>>().notNull().default({}),
    outputs: text('outputs', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    status: text('status', { enum: stackStatuses }).notNull(),
    statusReason: text('status_reason'),
    createdAt: createdAt(),
    updatedAt: time('updated_at'),
  },
  (t) => [uniqueIndex('stacks_project_name').on(t.projectId, t.name)],
)

/** A resource a stack made: its name in the template, the real resource's ID, and the properties it was made with. */
export const stackResources = sqliteTable(
  'stack_resources',
  {
    id: id('sres'),
    stackId: text('stack_id')
      .notNull()
      .references(() => stacks.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    physicalId: text('physical_id').notNull(),
    inputs: text('inputs', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    attributes: text('attributes', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    dependsOn: text('depends_on', { mode: 'json' }).$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('stack_resources_stack_name').on(t.stackId, t.name)],
)

export type Stack = typeof stacks.$inferSelect
export type StackResource = typeof stackResources.$inferSelect
