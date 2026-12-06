import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from './columns.schema'

export const nodeRoles = ['control', 'compute', 'storage', 'edge'] as const // edge: runs the shared HAProxy for load balancers
// `removed`: taken out of the cluster; the row stays as the record its instances and history point at.
export const nodeStatuses = ['joining', 'ready', 'offline', 'draining', 'removed'] as const

/** A machine in the cluster, as its agent reports it on `hello` and each heartbeat. */
export const nodes = sqliteTable('nodes', {
  id: id('node'),
  name: text('name').notNull().unique(),
  roles: text('roles', { mode: 'json' }).$type<(typeof nodeRoles)[number][]>().notNull(),
  status: text('status', { enum: nodeStatuses }).notNull().default('joining'),
  arch: text('arch'), // in Incus's names: x86_64, aarch64
  cpus: integer('cpus'),
  memoryMb: integer('memory_mb'),
  kvm: integer('kvm', { mode: 'boolean' }),
  kvmReason: text('kvm_reason'), // why the node can't run VMs, as its agent said
  // The disk under Incus's storage, in GB: its size, and what's free as of the last heartbeat.
  diskGb: integer('disk_gb'),
  diskFreeGb: integer('disk_free_gb'),
  // Where its Incus is, as its agent last said: missing, installed, or ready (a cluster member with its pool).
  incus: text('incus', { enum: ['missing', 'installed', 'ready'] }),
  agentVersion: text('agent_version'),
  protocol: integer('protocol'),
  // The SHA-256 of the node's secret, which its agent sends to connect. Never the secret.
  secretHash: text('secret_hash'),
  lastSeenAt: time('last_seen_at'),
  createdAt: createdAt(),
})
