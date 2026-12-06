import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createVpc, deleteVpc, getVpc } from '../services/vpcs/vpc.service'
import { found, plain } from './resource.util'

const input = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  cidr: z.string().describe('A private block from /16 to /28, such as 10.0.0.0/16'),
})

registerResource({
  type: 'cloudhatch::network::vpc',
  description: 'A private network for a project, split into subnets',
  input,
  outputs: { id: 'The VPC id', cidr: 'Its address block', mode: 'lite or ovn' },
  replaceOn: ['name', 'cidr'],
  create: async (ctx, value) => {
    const vpc = await plain(createVpc(ctx.projectId, value, ctx.actor))
    return { id: vpc.id, attributes: { cidr: vpc.cidr, mode: vpc.mode } }
  },
  read: async (ctx, id) => {
    const vpc = await found(getVpc(ctx.projectId, id))
    return vpc && { input: { name: vpc.name, cidr: vpc.cidr }, attributes: { cidr: vpc.cidr, mode: vpc.mode }, ready: true }
  },
  delete: (ctx, id) => plain(deleteVpc(ctx.projectId, id, ctx.actor)),
})
