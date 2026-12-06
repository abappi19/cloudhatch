import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { projectScope } from '@cloudhatch/feature-projects'
import { requestAction, requestResize } from '../../services/instances/actions.service'
import { InstanceSchema } from '../../consts/instance-schema.const'
import { findInstance } from '../../services/instances/instances.service'
import { describeInstance } from '../../services/instances/network.service'
import { actionRoute } from './[action].route'
import { consoleLogRoute } from './console-log.route'
import { createImageRoute } from './create-image.route'
import { userDataRoute } from './user-data.route'

const detail = (summary: string) => ({ tags: ['Compute'], summary })

export const instanceRoute = new Elysia()
  .use(guard)
  .use(projectScope('instance'))
  .get(
    '/:id',
    async ({ projectId, params, status }) => {
      const instance = await findInstance(projectId, params.id)
      return instance ? describeInstance(instance) : status(404, 'Instance not found')
    },
    { response: { 200: InstanceSchema, 404: t.String() }, detail: detail('Get an instance') },
  )
  .patch(
    '/:id',
    async ({ projectId, params, body, principal, status }) => {
      const result = await requestResize(projectId, params.id, body, principal!.id)
      if (result === undefined) return status(404, 'Instance not found')
      if (result !== true) return status(result.startsWith('Stop') ? 409 : result.endsWith('quota is used up') ? 403 : 400, result)
      return status(202, await describeInstance((await findInstance(projectId, params.id))!))
    },
    {
      body: t.Object({
        instanceType: t.Optional(t.String({ description: 'Another type; the instance must be stopped' })),
        rootDiskGb: t.Optional(t.Integer({ minimum: 1, maximum: 65536, description: 'A bigger root disk, in GB; it grows while the instance runs' })),
      }),
      detail: detail('Resize an instance: another type, or a bigger root disk'),
    },
  )
  .delete(
    '/:id',
    async ({ projectId, params, principal, status }) => {
      if (await requestAction(projectId, params.id, 'terminate', principal!.id))
        return status(202, await describeInstance((await findInstance(projectId, params.id))!))
      return (await findInstance(projectId, params.id)) ? status(409, 'The instance is already terminating') : status(404, 'Instance not found')
    },
    { detail: detail('Terminate an instance') },
  )
  .use(actionRoute)
  .use(consoleLogRoute)
  .use(createImageRoute)
  .use(userDataRoute)
