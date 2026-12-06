import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessagingName, detail } from '../../../../../../../consts/shapes.const'
import { unsubscribe } from '../../../../../../../services/nats/topics.service'
import { subscriptionMessagesRoute } from './messages'

// /v1/projects/:project/managed-services/:service/topics/:topic/subscriptions/:subscription
export const subscriptionRoute = new Elysia({ prefix: '/:subscription' })
  .use(guard)
  .use(projectScope('managed'))
  .delete(
    '/',
    async ({ params, principal, status }) => {
      await unsubscribe(params.project, params.service, params.topic, params.subscription, principal)
      return status(204)
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), topic: MessagingName, subscription: MessagingName }),
      detail: detail('Managed services', 'Delete a subscription and what it has not received'),
    },
  )
  .use(subscriptionMessagesRoute)
