import { t } from 'elysia'
import { engines, sizes } from '@cloudhatch/managed'
import { backupTriggers, serviceStatuses } from '../db/managed-services.schema'

export const EngineName = t.UnionEnum(Object.keys(engines) as [keyof typeof engines])
export const SizeName = t.UnionEnum(Object.keys(sizes) as [keyof typeof sizes])

/** A managed service as the API shows it. Never its password: that is GET …/credentials. */
export const Service = t.Object({
  id: t.String(),
  projectId: t.String(),
  name: t.String(),
  engine: t.String(),
  version: t.String(),
  size: t.String(),
  storageGb: t.Integer(),
  subnetId: t.String(),
  status: t.UnionEnum(serviceStatuses),
  endpoint: t.Nullable(t.String({ description: 'The private IP clients connect to, in the subnet' })),
  port: t.Integer(),
  username: t.String(),
  linkedId: t.Nullable(t.String({ description: 'The service this one keeps its data in' })),
  nodeId: t.Nullable(t.String({ description: 'The node it runs on, once placed' })),
  keepBackups: t.Integer({ description: 'How many of the newest daily backups are kept' }),
  keepDays: t.Nullable(t.Integer({ description: 'Daily backups younger than this many days are kept too' })),
  createdAt: t.Date(),
})

/** How long daily backups are kept: the newest `keepBackups`, and any younger than `keepDays`. */
export const Retention = {
  keepBackups: t.Optional(t.Integer({ minimum: 1, maximum: 365, description: 'How many of the newest daily backups to keep (7 unless given)' })),
  keepDays: t.Optional(t.Nullable(t.Integer({ minimum: 1, maximum: 3650, description: 'Also keep daily backups younger than this many days' }))),
}

export const Backup = t.Object({
  id: t.String(),
  serviceId: t.String(),
  sizeBytes: t.Integer(),
  trigger: t.UnionEnum(backupTriggers),
  createdAt: t.Date(),
})

export const Site = t.Object({
  id: t.String(),
  projectId: t.String(),
  serviceId: t.String(),
  name: t.String(),
  domain: t.String(),
  websiteId: t.String(),
  snippet: t.String({ description: 'The script tag to put in the pages to count' }),
  createdAt: t.Date(),
})

export const detail = (tag: string, summary: string) => ({ tags: [tag], summary })
