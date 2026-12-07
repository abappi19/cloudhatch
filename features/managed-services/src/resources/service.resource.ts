import { z } from 'zod'
import { env } from '@cloudhatch/core/consts/env'
import { engines, sizes } from '@cloudhatch/managed'
import { registerResource } from '@cloudhatch/resources'
import { createService, findService, requestChange, setRetention } from '../services/services.service'

const input = z.object({
  name: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,59}$/)
    .describe('Lower-case letters, digits and dashes, starting with a letter'),
  engine: z.enum(Object.keys(engines) as [keyof typeof engines]),
  version: z.string().describe("One of the engine's versions, such as `17` for PostgreSQL"),
  size: z.enum(Object.keys(sizes) as [keyof typeof sizes]),
  storageGb: z.number().int().min(1).max(4096).default(10),
  subnetId: z.string().describe('The subnet the service gets its private IP in'),
  keepBackups: z.number().int().min(1).max(365).default(7).describe('How many of the newest daily backups to keep'),
  keepDays: z.number().int().min(1).max(3650).nullable().default(null).describe('Also keep daily backups younger than this many days'),
})

const attributes = (s: NonNullable<Awaited<ReturnType<typeof findService>>>) => ({
  endpoint: s.endpoint,
  port: s.port,
  username: s.username,
  hostname: s.hostname,
})

registerResource({
  type: 'cloudhatch::managed::service',
  description: 'A managed database, cache, queue or other service',
  input,
  outputs: {
    id: 'The service id',
    endpoint: 'The private IP clients connect to',
    port: 'The port clients connect to',
    username: 'The admin user',
    hostname: 'Where a registry is published over HTTPS',
  },
  replaceOn: ['name', 'engine', 'version', 'size', 'storageGb', 'subnetId'],
  create: async (ctx, value) => {
    // A registry's token service is at the API's public address; stacks run with no request to read it from.
    const result = await createService(ctx.projectId, value, ctx.actor, (env.CLOUDHATCH_PUBLIC_URL ?? '').replace(/\/$/, ''))
    if (result === 'version') throw new Error(`${value.engine} has no version ${value.version} that can run`)
    if (result === 'taken') throw new Error(`A managed service named ${value.name} already exists`)
    if (result === 'quota') throw new Error("The project's quotas have no room for it")
    return { id: result.id, attributes: attributes(result) }
  },
  read: async (ctx, id) => {
    const s = await findService(ctx.projectId, id)
    return (
      s && {
        input: {
          name: s.name,
          engine: s.engine as keyof typeof engines,
          version: s.version,
          size: s.size as keyof typeof sizes,
          storageGb: s.storageGb,
          subnetId: s.subnetId,
          keepBackups: s.keepBackups,
          keepDays: s.keepDays,
        },
        attributes: attributes(s),
        ready: s.status === 'available',
        failed: s.status === 'failed' ? 'The managed service failed' : undefined,
      }
    )
  },
  update: async (ctx, id, { keepBackups, keepDays }) => {
    if (!(await setRetention(ctx.projectId, id, { keepBackups, keepDays }, ctx.principal))) throw new Error('Managed service not found')
  },
  delete: async (ctx, id) => {
    const service = await requestChange(ctx.projectId, id, ['available', 'stopped', 'failed'], 'deleting', 'delete', ctx.actor, { skipFinalBackup: false })
    if (!service && (await findService(ctx.projectId, id))?.status !== 'deleting') throw new Error('The service must be available, stopped or failed for this')
  },
})
