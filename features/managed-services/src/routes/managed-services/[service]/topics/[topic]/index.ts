import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { MessageBody, MessagingName, detail } from '../../../../../consts/shapes.const'
import { send } from '../../../../../services/nats/messages.service'
import { deleteTopic, topicSubject } from '../../../../../services/nats/topics.service'
import { subscriptionsRoute } from './subscriptions'

const params = t.Object({ project: t.String(), service: t.String(), topic: MessagingName })

// /v1/projects/:project/managed-services/:service/topics/:topic
export const topicRoute = new Elysia({ prefix: '/:topic' })
  .use(guard)
  .use(projectScope('managed'))
  .delete(
    '/',
    async ({ params, principal, status }) => {
      await deleteTopic(params.project, params.service, params.topic, principal)
      return status(204)
    },
    { params, detail: detail('Managed services', 'Delete a topic, its messages and its subscriptions') },
  )
  .post('/messages', async ({ params, body, status }) => status(201, await send(params.project, params.service, topicSubject(params.topic), body.body)), {
    params,
    body: MessageBody,
    response: { 201: t.Object({ sequence: t.Integer() }) },
    detail: detail('Managed services', 'Publish a message to every subscription of a topic'),
  })
  .use(subscriptionsRoute)
