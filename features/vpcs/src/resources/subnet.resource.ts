import { z } from 'zod'
import { found, plain, registerResource } from '@cloudhatch/resources'
import { createSubnet, deleteSubnet, getSubnet } from '../services/vpcs/subnet.service'

const input = z.object({
  vpcId: z.string(),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  cidrBlock: z.string().describe("A block inside the VPC's, from /16 to /28"),
  nat: z.boolean().default(true).describe('Outbound internet through the node'),
})

registerResource({
  type: 'cloudhatch::network::subnet',
  description: "A block of a VPC's addresses that instances attach to",
  input,
  outputs: { id: 'The subnet id', cidrBlock: 'Its address block' },
  replaceOn: ['vpcId', 'name', 'cidrBlock', 'nat'],
  create: async (ctx, { vpcId, ...body }) => {
    const subnet = await plain(createSubnet(ctx.projectId, vpcId, body, ctx.actor))
    return { id: subnet.id, attributes: { cidrBlock: subnet.cidrBlock } }
  },
  read: async (ctx, id) => {
    const s = await found(getSubnet(ctx.projectId, id))
    return (
      s && {
        input: { vpcId: s.vpcId, name: s.name, cidrBlock: s.cidrBlock, nat: s.nat },
        attributes: { cidrBlock: s.cidrBlock },
        ready: s.status === 'available',
      }
    )
  },
  delete: async (ctx, id) => {
    await plain(deleteSubnet(ctx.projectId, id, ctx.actor))
  },
})
