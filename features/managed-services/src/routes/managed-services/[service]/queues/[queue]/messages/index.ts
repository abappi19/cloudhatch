import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessageBody, MessagingName, ReceiveQuery, Received, detail } from '../../../../../../consts/shapes.const'
import { receive, send } from '../../../../../../services/nats/messages.service'
import { queueConsumer, queueStream, queueSubject } from '../../../../../../services/nats/queues.service'
import { ackRoute } from './ack.route'

const params = t.Object({ project: t.String(), service: t.String(), queue: MessagingName })

// /v1/projects/:project/managed-services/:service/queues/:queue/messages
export const messagesRoute = new Elysia({ prefix: '/messages' })
  .use(guard)
  .use(projectScope('managed'))
  .post('/', async ({ params, body, status }) => status(201, await send(params.project, params.service, queueSubject(params.queue), body.body)), {
    params,
    body: MessageBody,
    response: { 201: t.Object({ sequence: t.Integer() }) },
    detail: detail('Managed services', 'Send a message to a queue'),
  })
  .get('/', ({ params, query }) => receive(params.project, params.service, queueStream(params.queue), queueConsumer, query.max, query.waitSeconds), {
    params,
    query: ReceiveQuery,
    response: t.Array(Received),
    detail: detail('Managed services', 'Receive messages from a queue, each hidden from other receivers until acknowledged or its visibility timeout passes'),
  })
  .use(ackRoute)
