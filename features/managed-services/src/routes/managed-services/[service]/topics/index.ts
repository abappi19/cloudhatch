import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessagingName, detail } from '../../../../consts/shapes.const'
import { createTopic, listTopics } from '../../../../services/nats/topics.service'
import { topicRoute } from './[topic]'

const params = t.Object({ project: t.String(), service: t.String() })
const Topic = t.Object({
  name: t.String(),
  subject: t.String({ description: 'The NATS subject direct clients publish to' }),
  messages: t.Integer(),
  retentionHours: t.Number(),
})

// /v1/projects/:project/managed-services/:service/topics
export const topicsRoute = new Elysia({ prefix: '/topics' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listTopics(params.project, params.service), {
    params,
    response: t.Array(Topic),
    detail: detail('Managed services', "List a NATS service's topics"),
  })
  .post('/', async ({ params, body, principal, status }) => status(201, await createTopic(params.project, params.service, body, principal)), {
    params,
    body: t.Object({
      name: MessagingName,
      retentionHours: t.Integer({ minimum: 1, maximum: 24 * 30, default: 24, description: 'How long messages are kept for subscriptions to read' }),
    }),
    response: { 201: Topic },
    detail: detail('Managed services', 'Create a topic in a NATS service'),
  })
  .use(topicRoute)
