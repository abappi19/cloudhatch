import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Acks, MessagingName, ReceiveQuery, Received, detail } from '../../../../../../../../consts/shapes.const'
import { ack, receive } from '../../../../../../../../services/nats/messages.service'
import { topicStream } from '../../../../../../../../services/nats/topics.service'

const params = t.Object({ project: t.String(), service: t.String(), topic: MessagingName, subscription: MessagingName })

// /v1/projects/:project/managed-services/:service/topics/:topic/subscriptions/:subscription/messages
export const subscriptionMessagesRoute = new Elysia({ prefix: '/messages' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params, query }) => receive(params.project, params.service, topicStream(params.topic), params.subscription, query.max, query.waitSeconds), {
    params,
    query: ReceiveQuery,
    response: t.Array(Received),
    detail: detail('Managed services', "Receive a subscription's messages"),
  })
  .post(
    '/ack',
    async ({ params, body, status }) => {
      await ack(params.project, params.service, topicStream(params.topic), body.receipts)
      return status(204)
    },
    { params, body: Acks, detail: detail('Managed services', "Acknowledge a subscription's received messages") },
  )
