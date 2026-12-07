import { AckPolicy, RetentionPolicy } from '@nats-io/jetstream'
import { status } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { nanos, withNats } from './connection.service'

// A queue is a work-queue stream `queue-<name>` on subject `queues.<name>`, read through one durable consumer:
// each message goes to one receiver, and comes back after the visibility timeout unless acknowledged.
export const queueStream = (name: string) => `queue-${name}`
export const queueSubject = (name: string) => `queues.${name}`
const CONSUMER = 'receivers'

const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, name: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message: `Queue ${name}` })

export const listQueues = (projectId: string, serviceId: string) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    const queues = []
    for await (const stream of jsm.streams.list()) {
      if (!stream.config.name.startsWith('queue-')) continue
      const consumer = await jsm.consumers.info(stream.config.name, CONSUMER)
      queues.push({
        name: stream.config.name.slice('queue-'.length),
        subject: stream.config.subjects[0]!,
        messages: stream.state.messages,
        visibilityTimeoutSeconds: consumer.config.ack_wait! / nanos(1),
        maxReceives: consumer.config.max_deliver!,
      })
    }
    return queues
  })

type NewQueue = { name: string; visibilityTimeoutSeconds: number; maxReceives: number }

/** Creates the queue. Messages are kept 14 days at most; one received `maxReceives` times without an ack isn't handed out again. */
export const createQueue = (projectId: string, serviceId: string, { name, visibilityTimeoutSeconds, maxReceives }: NewQueue, principal: Principal | null) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (await jsm.streams.info(queueStream(name)).catch(() => undefined)) throw status(409, `A queue named ${name} already exists`)
    await jsm.streams.add({ name: queueStream(name), subjects: [queueSubject(name)], retention: RetentionPolicy.Workqueue, max_age: nanos(14 * 86_400) })
    await jsm.consumers.add(queueStream(name), {
      durable_name: CONSUMER,
      ack_policy: AckPolicy.Explicit,
      ack_wait: nanos(visibilityTimeoutSeconds),
      max_deliver: maxReceives,
    })
    await log(principal, projectId, serviceId, 'managed.queue.create', name)
    return { name, subject: queueSubject(name), messages: 0, visibilityTimeoutSeconds, maxReceives }
  })

export const deleteQueue = (projectId: string, serviceId: string, name: string, principal: Principal | null) =>
  withNats(projectId, serviceId, async ({ jsm }) => {
    if (!(await jsm.streams.delete(queueStream(name)).catch(() => false))) throw status(404, 'Queue not found')
    await log(principal, projectId, serviceId, 'managed.queue.delete', name)
  })

export const queueConsumer = CONSUMER
