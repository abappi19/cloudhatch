import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia } from 'elysia'
import { incusFor } from '@cloudhatch/feature-nodes'
import { projectScope } from '@cloudhatch/feature-projects'
import { findInstance } from '../../services/instances/instances.service'

export const consoleLogRoute = new Elysia()
  .use(guard)
  .use(projectScope('instance'))
  .get(
    '/:id/console-log',
    async ({ projectId, params, status }) => {
      const instance = await findInstance(projectId, params.id)
      if (!instance) return status(404, 'Instance not found')
      if (!instance.nodeId || instance.state === 'terminated') return ''
      return incusFor(instance.projectId, instance.nodeId).instances.consoleLog(instance.id)
    },
    { detail: { tags: ['Compute'], summary: 'Read what the instance has written to its console' } },
  )
