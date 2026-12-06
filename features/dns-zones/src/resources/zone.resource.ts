import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createZone, deleteZone, getZone } from '../services/zones/zone.service'
import { found, plain } from './resource.util'

const input = z.object({ name: z.string().describe('The domain, such as example.com') })

registerResource({
  type: 'cloudhatch::dns::zone',
  description: 'A DNS zone the cluster serves',
  input,
  outputs: { id: 'The zone id', name: 'The domain' },
  replaceOn: ['name'],
  create: async (ctx, value) => {
    const zone = await plain(createZone(ctx.projectId, value.name, ctx.actor))
    return { id: zone.id, attributes: { name: zone.name } }
  },
  read: async (ctx, id) => {
    const zone = await found(getZone(ctx.projectId, id))
    return zone && { input: { name: zone.name }, attributes: { name: zone.name }, ready: zone.status === 'available' }
  },
  delete: async (ctx, id) => {
    await plain(deleteZone(ctx.projectId, id, ctx.actor))
  },
})
