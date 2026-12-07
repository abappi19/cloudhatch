import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Name } from '@cloudhatch/feature-vpcs'
import { Listener } from '../../consts/schemas.const'
import { createLoadBalancer, listLoadBalancers } from '../../services/load-balancers/load-balancer.service'
import { loadBalancerRoute } from './[lb].route'

export const loadBalancersRoutes = new Elysia({ prefix: '/load-balancers', tags: ['Load balancers'] })
  .use(guard)
  .use(projectScope('load-balancer'))
  .get('/', ({ projectId }) => listLoadBalancers(projectId), { detail: { summary: 'List load balancers' } })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createLoadBalancer(projectId, body, principal!.id)), {
    body: t.Object({
      name: Name,
      type: t.Union([t.Literal('network'), t.Literal('application')], { description: 'network: tcp listeners; application: http and https' }),
      subnetId: t.String(),
      address: t.Optional(
        t.String({
          description:
            'The IPv4 address to listen on: an edge node address, or one routed to the cluster; network load balancers in OVN mode take the next free one in the public range without it',
        }),
      ),
      listeners: t.Array(Listener, { minItems: 1 }),
    }),
    detail: { summary: 'Create a load balancer' },
  })
  .use(loadBalancerRoute)
