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
  hostname: t.Nullable(t.String({ description: 'Where a registry is published over HTTPS, once it has a certificate' })),
  certificateExpiresAt: t.Nullable(t.Date()),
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

/** A queue or topic name, which NATS also uses in its stream and subject names. */
export const MessagingName = t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lower-case letters, digits and dashes, starting with a letter' })

export const Received = t.Object({
  receipt: t.String({ description: 'Acknowledge the message with this, before its visibility timeout' }),
  body: t.String(),
  receiveCount: t.Integer({ description: 'How many times it has been handed out, this time included' }),
  sentAt: t.Date(),
})

/** The query that receives messages. */
export const ReceiveQuery = t.Object({
  max: t.Integer({ minimum: 1, maximum: 100, default: 10 }),
  waitSeconds: t.Integer({ minimum: 0, maximum: 20, default: 0, description: 'How long to wait for a first message' }),
})

/** A message to send: text up to 256 KiB. Larger ones belong in a bucket, with their key in the message. */
export const MessageBody = t.Object({ body: t.String({ maxLength: 262_144 }) })

export const Acks = t.Object({ receipts: t.Array(t.String(), { minItems: 1, maxItems: 100 }) })

export const detail = (tag: string, summary: string) => ({ tags: [tag], summary })
