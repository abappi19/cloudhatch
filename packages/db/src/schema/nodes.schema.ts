import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from './columns.schema'

export const nodeRoles = ['control', 'compute', 'storage', 'edge'] as const // edge: runs the shared HAProxy for load balancers
export const nodeStatuses = ['joining', 'ready', 'offline', 'draining'] as const

/** A machine in the cluster, as its agent reports it on `hello` and each heartbeat. */
export const nodes = sqliteTable('nodes', {
  id: id('node'),
  name: text('name').notNull().unique(),
  roles: text('roles', { mode: 'json' }).$type<(typeof nodeRoles)[number][]>().notNull(),
  status: text('status', { enum: nodeStatuses }).notNull().default('joining'),
  arch: text('arch'),
  cpus: integer('cpus'),
  memoryMb: integer('memory_mb'),
  kvm: integer('kvm', { mode: 'boolean' }),
  agentVersion: text('agent_version'),
  protocol: integer('protocol'),
  // The SHA-256 of the node's secret, which its agent sends to connect. Never the secret.
  secretHash: text('secret_hash'),
  lastSeenAt: time('last_seen_at'),
  createdAt: createdAt(),
})
