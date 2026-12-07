import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Acks, MessagingName, detail } from '../../../../../../consts/shapes.const'
import { ack } from '../../../../../../services/nats/messages.service'
import { queueStream } from '../../../../../../services/nats/queues.service'

// /v1/projects/:project/managed-services/:service/queues/:queue/messages/ack
export const ackRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .post(
    '/ack',
    async ({ params, body, status }) => {
      await ack(params.project, params.service, queueStream(params.queue), body.receipts)
      return status(204)
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), queue: MessagingName }),
      body: Acks,
      detail: detail('Managed services', 'Acknowledge received messages, which removes them from the queue'),
    },
  )
