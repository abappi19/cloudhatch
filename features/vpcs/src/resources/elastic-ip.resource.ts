import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { allocateElasticIp, getElasticIp, releaseElasticIp } from '../services/elastic-ips/elastic-ip.service'
import { found, plain } from './resource.util'

const input = z.object({ address: z.string().describe('An IPv4 address the node answers on, its own or one routed to it') })

registerResource({
  type: 'cloudhatch::network::elastic-ip',
  description: 'A public address taken for the project',
  input,
  outputs: { id: 'The elastic IP id', address: 'The public address' },
  replaceOn: ['address'],
  create: async (ctx, value) => {
    const eip = await plain(allocateElasticIp(ctx.projectId, value.address, ctx.actor))
    return { id: eip.id, attributes: { address: eip.address } }
  },
  read: async (ctx, id) => {
    const eip = await found(getElasticIp(ctx.projectId, id))
    return eip && { input: { address: eip.address }, attributes: { address: eip.address }, ready: true }
  },
  delete: (ctx, id) => plain(releaseElasticIp(ctx.projectId, id, ctx.actor)),
})
