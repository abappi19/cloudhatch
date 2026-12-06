import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Name } from '@cloudhatch/feature-vpcs'
import { HealthCheck, Port, Target } from '../../consts/schemas.const'
import { createTargetGroup, listTargetGroups } from '../../services/target-groups/target-group.service'
import { targetGroupRoutes } from './[tg]'

export const targetGroupsRoutes = new Elysia({ prefix: '/target-groups', tags: ['Load balancers'] })
  .use(guard)
  .use(projectScope('load-balancer'))
  .get('/', ({ projectId }) => listTargetGroups(projectId), { detail: { summary: 'List target groups' } })
  .post('/', async ({ projectId, body, principal, status }) => status(201, await createTargetGroup(projectId, body, principal!.id)), {
    body: t.Object({
      vpcId: t.String(),
      name: Name,
      protocol: t.Union([t.Literal('tcp'), t.Literal('http')]),
      port: Port,
      healthCheck: t.Optional(HealthCheck),
      targets: t.Optional(t.Array(Target)),
    }),
    detail: { summary: 'Create a target group' },
  })
  .use(targetGroupRoutes)
