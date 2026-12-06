import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Listener } from '../../consts/schemas.const'
import { deleteLoadBalancer, getLoadBalancer, setListeners } from '../../services/load-balancers/load-balancer.service'

export const loadBalancerRoute = new Elysia()
  .use(guard)
  .use(projectScope('load-balancer'))
  .get('/:lb', ({ projectId, params }) => getLoadBalancer(projectId, params.lb), { detail: { summary: 'Get a load balancer' } })
  .put('/:lb', async ({ projectId, params, body, principal, status }) => status(202, await setListeners(projectId, params.lb, body.listeners, principal!.id)), {
    body: t.Object({ listeners: t.Array(Listener, { minItems: 1 }) }),
    detail: { summary: "Replace a load balancer's listeners" },
  })
  .delete('/:lb', async ({ projectId, params, principal, status }) => status(202, await deleteLoadBalancer(projectId, params.lb, principal!.id)), {
    detail: { summary: 'Delete a load balancer' },
  })
