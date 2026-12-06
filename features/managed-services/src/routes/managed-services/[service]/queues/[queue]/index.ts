import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessagingName, detail } from '../../../../../consts/shapes.const'
import { deleteQueue } from '../../../../../services/nats/queues.service'
import { messagesRoute } from './messages'

// /v1/projects/:project/managed-services/:service/queues/:queue
export const queueRoute = new Elysia({ prefix: '/:queue' })
  .use(guard)
  .use(projectScope('managed'))
  .delete(
    '/',
    async ({ params, principal, status }) => {
      await deleteQueue(params.project, params.service, params.queue, principal)
      return status(204)
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), queue: MessagingName }),
      detail: detail('Managed services', 'Delete a queue and its messages'),
    },
  )
  .use(messagesRoute)
