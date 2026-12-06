import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteTargetGroup, getTargetGroup } from '../../../services/target-groups/target-group.service'
import { targetsRoute } from './targets.route'

export const targetGroupRoutes = new Elysia({ prefix: '/:tg' })
  .use(guard)
  .use(projectScope('load-balancer'))
  .get('/', ({ projectId, params }) => getTargetGroup(projectId, params.tg), { detail: { summary: 'Get a target group' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(204, await deleteTargetGroup(projectId, params.tg, principal!.id)), {
    detail: { summary: 'Delete a target group no load balancer uses' },
  })
  .use(targetsRoute)
