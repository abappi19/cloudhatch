import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessagingName, detail } from '../../../../../../consts/shapes.const'
import { listSubscriptions, subscribe } from '../../../../../../services/nats/topics.service'
import { subscriptionRoute } from './[subscription]'

const params = t.Object({ project: t.String(), service: t.String(), topic: MessagingName })
const Subscription = t.Object({ name: t.String(), pending: t.Integer({ description: 'Messages not yet received' }), visibilityTimeoutSeconds: t.Integer() })

// /v1/projects/:project/managed-services/:service/topics/:topic/subscriptions
export const subscriptionsRoute = new Elysia({ prefix: '/subscriptions' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listSubscriptions(params.project, params.service, params.topic), {
    params,
    response: t.Array(Subscription),
    detail: detail('Managed services', "List a topic's subscriptions"),
  })
  .post('/', async ({ params, body, principal, status }) => status(201, await subscribe(params.project, params.service, params.topic, body, principal)), {
    params,
    body: t.Object({
      name: MessagingName,
      visibilityTimeoutSeconds: t.Integer({
        minimum: 1,
        maximum: 43_200,
        default: 30,
        description: 'How long a received message stays hidden before it is handed out again',
      }),
    }),
    response: { 201: Subscription },
    detail: detail('Managed services', 'Subscribe to a topic: the subscription gets every message published from now on'),
  })
  .use(subscriptionRoute)
