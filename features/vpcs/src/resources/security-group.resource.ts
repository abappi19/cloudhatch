import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createSecurityGroup, deleteSecurityGroup, getSecurityGroup, setRules } from '../services/security-groups/security-group.service'
import { found, plain } from './resource.util'

const rule = z.object({
  protocol: z.enum(['tcp', 'udp', 'icmp', 'all']),
  ports: z.string().optional().describe('One port (443) or a range (8000-8100), tcp and udp only'),
  cidr: z.string().describe('Where ingress comes from or egress goes: an address or CIDR block, 0.0.0.0/0 for anywhere'),
  description: z.string().optional(),
})

const input = z.object({
  vpcId: z.string(),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  description: z.string().default(''),
  ingress: z.array(rule).default([]),
  egress: z.array(rule).default([{ protocol: 'all', cidr: '0.0.0.0/0' }]),
})

registerResource({
  type: 'cloudhatch::network::security-group',
  description: 'Firewall rules for the instances in a VPC that use it',
  input,
  outputs: { id: 'The security group id' },
  replaceOn: ['vpcId', 'name', 'description'],
  create: async (ctx, value) => {
    const group = await plain(createSecurityGroup(ctx.projectId, value, ctx.actor))
    return { id: group.id, attributes: {} }
  },
  read: async (ctx, id) => {
    const g = await found(getSecurityGroup(ctx.projectId, id))
    return (
      g && {
        input: { vpcId: g.vpcId, name: g.name, description: g.description, ingress: g.ingress, egress: g.egress },
        attributes: {},
        ready: g.status === 'available',
      }
    )
  },
  update: async (ctx, id, { ingress, egress }) => {
    await plain(setRules(ctx.projectId, id, { ingress, egress }, ctx.actor))
  },
  delete: async (ctx, id) => {
    await plain(deleteSecurityGroup(ctx.projectId, id, ctx.actor))
  },
})
