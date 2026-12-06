import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createTargetGroup, deleteTargetGroup, getTargetGroup, setTargets } from '../services/target-groups/target-group.service'
import { found, plain } from './resource.util'

export const port = z.number().int().min(1).max(65535)

const input = z.object({
  vpcId: z.string(),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  protocol: z.enum(['tcp', 'http']),
  port,
  healthCheck: z
    .object({
      path: z
        .string()
        .regex(/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/)
        .optional()
        .describe('http groups: the path to GET (default /)'),
      intervalSeconds: z.number().int().min(1).max(300).optional().describe('Default 10'),
    })
    .default({}),
  targets: z.array(z.object({ address: z.string().describe('An address in the VPC'), port: port.optional(), instanceId: z.string().optional() })).default([]),
})

registerResource({
  type: 'cloudhatch::network::target-group',
  description: 'The addresses a load balancer listener sends traffic to',
  input,
  outputs: { id: 'The target group id' },
  replaceOn: ['vpcId', 'name', 'protocol', 'port', 'healthCheck'],
  create: async (ctx, value) => {
    const group = await plain(createTargetGroup(ctx.projectId, value, ctx.actor))
    return { id: group.id, attributes: {} }
  },
  read: async (ctx, id) => {
    const g = await found(getTargetGroup(ctx.projectId, id))
    return (
      g && {
        input: { vpcId: g.vpcId, name: g.name, protocol: g.protocol, port: g.port, healthCheck: g.healthCheck, targets: g.targets },
        attributes: {},
        ready: true,
      }
    )
  },
  update: async (ctx, id, { targets }) => {
    await plain(setTargets(ctx.projectId, id, targets, ctx.actor))
  },
  delete: (ctx, id) => plain(deleteTargetGroup(ctx.projectId, id, ctx.actor)),
})
