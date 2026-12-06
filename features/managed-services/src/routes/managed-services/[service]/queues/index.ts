import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessagingName, detail } from '../../../../consts/shapes.const'
import { createQueue, listQueues } from '../../../../services/nats/queues.service'
import { queueRoute } from './[queue]'

const params = t.Object({ project: t.String(), service: t.String() })
const Queue = t.Object({
  name: t.String(),
  subject: t.String({ description: 'The NATS subject direct clients publish to' }),
  messages: t.Integer(),
  visibilityTimeoutSeconds: t.Integer(),
  maxReceives: t.Integer(),
})

// /v1/projects/:project/managed-services/:service/queues
export const queuesRoute = new Elysia({ prefix: '/queues' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listQueues(params.project, params.service), {
    params,
    response: t.Array(Queue),
    detail: detail('Managed services', "List a NATS service's queues"),
  })
  .post('/', async ({ params, body, principal, status }) => status(201, await createQueue(params.project, params.service, body, principal)), {
    params,
    body: t.Object({
      name: MessagingName,
      visibilityTimeoutSeconds: t.Integer({
        minimum: 1,
        maximum: 43_200,
        default: 30,
        description: 'How long a received message stays hidden before it is handed out again',
      }),
      maxReceives: t.Integer({ minimum: 1, maximum: 1000, default: 5, description: 'How many times a message is handed out before it stops coming back' }),
    }),
    response: { 201: Queue },
    detail: detail('Managed services', 'Create a queue in a NATS service'),
  })
  .use(queueRoute)
