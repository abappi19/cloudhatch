import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createLoadBalancer, deleteLoadBalancer, getLoadBalancer, setListeners } from '../services/load-balancers/load-balancer.service'
import { found, plain } from './resource.util'
import { port } from './target-group.resource'

const targetGroupId = z.string().regex(/^tg-[0-9a-f]{17}$/)

const listener = z.object({
  protocol: z.enum(['tcp', 'http', 'https']),
  port,
  targetGroupId,
  rules: z
    .array(
      z.object({
        host: z
          .string()
          .regex(/^[A-Za-z0-9*.-]+$/)
          .optional()
          .describe('Requests for this host name'),
        pathPrefix: z
          .string()
          .regex(/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/)
          .optional()
          .describe('Requests whose path starts with this'),
        targetGroupId,
      }),
    )
    .optional()
    .describe('Checked in order before the default target group (http and https only)'),
  certificate: z.string().optional().describe('https only: the certificate, its chain and its private key as one PEM'),
})

const input = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  type: z.enum(['network', 'application']).describe('network: tcp listeners; application: http and https'),
  subnetId: z.string(),
  address: z.string().describe('The IPv4 address to listen on: an edge node address, or in OVN mode one in the uplink ranges'),
  listeners: z.array(listener).min(1),
})

registerResource({
  type: 'cloudhatch::network::load-balancer',
  description: 'A network or application load balancer in a subnet',
  input,
  outputs: { id: 'The load balancer id', address: 'The address it listens on', engine: 'haproxy or ovn' },
  replaceOn: ['name', 'type', 'subnetId', 'address'],
  create: async (ctx, value) => {
    const lb = await plain(createLoadBalancer(ctx.projectId, value, ctx.actor))
    return { id: lb.id, attributes: { address: lb.address, engine: lb.engine } }
  },
  // Listeners come back without their certificates, which the API never shows.
  read: async (ctx, id) => {
    const lb = await found(getLoadBalancer(ctx.projectId, id))
    return (
      lb && {
        input: { name: lb.name, type: lb.type, subnetId: lb.subnetId, address: lb.address, listeners: lb.listeners },
        attributes: { address: lb.address, engine: lb.engine },
        ready: lb.status === 'available',
      }
    )
  },
  update: async (ctx, id, { listeners }) => {
    await plain(setListeners(ctx.projectId, id, listeners, ctx.actor))
  },
  delete: async (ctx, id) => {
    await plain(deleteLoadBalancer(ctx.projectId, id, ctx.actor))
  },
})
