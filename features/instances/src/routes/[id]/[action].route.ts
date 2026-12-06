import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { projectScope } from '@cloudhatch/feature-projects'
import { actions, requestAction } from '../../services/instances/actions.service'
import { findInstance } from '../../services/instances/instances.service'
import { describeInstance } from '../../services/instances/network.service'

export const actionRoute = new Elysia()
  .use(guard)
  .use(projectScope('instance'))
  .post(
    '/:id/:action',
    async ({ projectId, params, principal, status }) => {
      if (await requestAction(projectId, params.id, params.action, principal!.id))
        return status(202, await describeInstance((await findInstance(projectId, params.id))!))
      const instance = await findInstance(projectId, params.id)
      return instance ? status(409, `A ${instance.state} instance cannot ${params.action}`) : status(404, 'Instance not found')
    },
    {
      params: t.Object({ project: t.String(), id: t.String(), action: t.UnionEnum(['start', 'stop', 'reboot'] as const satisfies (keyof typeof actions)[]) }),
      detail: { tags: ['Compute'], summary: 'Start, stop or reboot an instance' },
    },
  )
