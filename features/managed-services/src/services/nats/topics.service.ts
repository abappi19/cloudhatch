import { AckPolicy, DeliverPolicy } from '@nats-io/jetstream'
import { status } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { nanos, withNats } from './connection.service'

// A topic is a stream `topic-<name>` on subject `topics.<name>`; each subscription is a durable consumer of
// it that gets every message published after it was made.
export const topicStream = (name: string) => `topic-${name}`
export const topicSubject = (name: string) => `topics.${name}`

const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, message: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message })

export const listTopics = (projectId: string, serviceId: string) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    const topics = []
    for await (const stream of jsm.streams.list())
      if (stream.config.name.startsWith('topic-'))
        topics.push({
          name: stream.config.name.slice('topic-'.length),
          subject: stream.config.subjects[0]!,
          messages: stream.state.messages,
          retentionHours: stream.config.max_age / nanos(3600),
        })
    return topics
  })

export const createTopic = (
  projectId: string,
  serviceId: string,
  { name, retentionHours }: { name: string; retentionHours: number },
  principal: Principal | null,
) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (await jsm.streams.info(topicStream(name)).catch(() => undefined)) throw status(409, `A topic named ${name} already exists`)
    await jsm.streams.add({ name: topicStream(name), subjects: [topicSubject(name)], max_age: nanos(retentionHours * 3600) })
    await log(principal, projectId, serviceId, 'managed.topic.create', `Topic ${name}`)
    return { name, subject: topicSubject(name), messages: 0, retentionHours }
  })

export const deleteTopic = (projectId: string, serviceId: string, name: string, principal: Principal | null) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (!(await jsm.streams.delete(topicStream(name)).catch(() => false))) throw status(404, 'Topic not found')
    await log(principal, projectId, serviceId, 'managed.topic.delete', `Topic ${name}`)
  })

export const listSubscriptions = (projectId: string, serviceId: string, topic: string) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (!(await jsm.streams.info(topicStream(topic)).catch(() => undefined))) throw status(404, 'Topic not found')
    const subscriptions = []
    for await (const consumer of jsm.consumers.list(topicStream(topic)))
      subscriptions.push({ name: consumer.name, pending: consumer.num_pending, visibilityTimeoutSeconds: consumer.config.ack_wait! / nanos(1) })
    return subscriptions
  })

type NewSubscription = { name: string; visibilityTimeoutSeconds: number }

export const subscribe = (
  projectId: string,
  serviceId: string,
  topic: string,
  { name, visibilityTimeoutSeconds }: NewSubscription,
  principal: Principal | null,
) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (!(await jsm.streams.info(topicStream(topic)).catch(() => undefined))) throw status(404, 'Topic not found')
    if (await jsm.consumers.info(topicStream(topic), name).catch(() => undefined)) throw status(409, `A subscription named ${name} already exists`)
    await jsm.consumers.add(topicStream(topic), {
      durable_name: name,
      ack_policy: AckPolicy.Explicit,
      ack_wait: nanos(visibilityTimeoutSeconds),
      deliver_policy: DeliverPolicy.New,
    })
    await log(principal, projectId, serviceId, 'managed.subscription.create', `Subscription ${name} to topic ${topic}`)
    return { name, pending: 0, visibilityTimeoutSeconds }
  })

export const unsubscribe = (projectId: string, serviceId: string, topic: string, name: string, principal: Principal | null) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (!(await jsm.consumers.delete(topicStream(topic), name).catch(() => false))) throw status(404, 'Subscription not found')
    await log(principal, projectId, serviceId, 'managed.subscription.delete', `Subscription ${name} to topic ${topic}`)
  })
