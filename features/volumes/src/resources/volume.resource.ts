import { z } from 'zod'
import { found, plain, registerResource } from '@cloudhatch/resources'
import { createVolume, deleteVolume, getVolume, updateVolume } from '../services/volumes.service'

const limit = z
  .string()
  .regex(/^[1-9][0-9]*(iops|kB|MB|GB|KiB|MiB|GiB)$/)
  .nullable()
  .optional()
  .describe('A cap on IOPS (500iops) or bytes per second (100MB)')

const input = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  instanceId: z.string().optional().describe("Make the volume on this instance's node, so it can attach to it"),
  format: z.enum(['block', 'filesystem']).default('block').describe('block (the default) attaches to VMs only; filesystem to containers and VMs'),
  sizeGib: z.number().int().min(1).max(65536).describe('The size in GiB, which can only grow'),
  readLimit: limit,
  writeLimit: limit,
})

registerResource({
  type: 'cloudhatch::storage::volume',
  description: 'A block volume an instance can attach',
  input,
  outputs: { id: 'The volume id', nodeId: 'The node it lives on' },
  replaceOn: ['name', 'instanceId', 'format'],
  create: async (ctx, value) => {
    const volume = await plain(createVolume(ctx.projectId, value, ctx.actor))
    return { id: volume.id, attributes: { nodeId: volume.nodeId } }
  },
  read: async (ctx, id) => {
    const v = await found(getVolume(ctx.projectId, id))
    return (
      v && {
        input: { name: v.name, format: v.format, sizeGib: v.sizeGib, readLimit: v.readLimit, writeLimit: v.writeLimit },
        attributes: { nodeId: v.nodeId },
        ready: v.status === 'available' || v.status === 'in-use',
        failed: v.status === 'error' ? 'The volume failed' : undefined,
      }
    )
  },
  update: async (ctx, id, { sizeGib, readLimit, writeLimit }) => {
    await plain(updateVolume(ctx.projectId, id, { sizeGib, readLimit: readLimit ?? null, writeLimit: writeLimit ?? null }, ctx.actor))
  },
  delete: async (ctx, id) => {
    await plain(deleteVolume(ctx.projectId, id, ctx.actor))
  },
})
