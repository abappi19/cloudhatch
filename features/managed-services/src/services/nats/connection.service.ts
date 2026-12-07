import { jetstream, jetstreamManager, type JetStreamClient, type JetStreamManager } from '@nats-io/jetstream'
import { connect, type NatsConnection } from '@nats-io/transport-node'
import { status } from 'elysia'
import { engines } from '@cloudhatch/managed'
import { deps } from '../deps.service'
import { credentialsOf, loadService } from '../services.service'

export type Nats = { nc: NatsConnection; jsm: JetStreamManager; js: JetStreamClient }

/**
 * Signs in to the project's NATS service as its admin, runs `use`, and closes the connection. Answers
 * 404, 400 or 409 for a service that isn't there, isn't NATS or isn't available.
 *
 * ponytail: a connection per request; keep one per service once traffic warrants it.
 */
export async function withNats<T>(projectId: string, serviceId: string, use: (nats: Nats) => Promise<T>) {
  const service = await loadService(serviceId).catch(() => undefined)
  if (!service || service.projectId !== projectId || service.status === 'deleted') throw status(404, 'Managed service not found')
  if (service.engine !== 'nats') throw status(400, 'Only a NATS service has queues and topics')
  if (service.status !== 'available') throw status(409, 'The service must be available for this')
  const { host, port } = deps().reach(service.endpoint!, engines.nats.port)
  const { username, password } = await credentialsOf(service)
  const nc = await connect({ servers: `${host}:${port}`, user: username, pass: password, timeout: 5000 })
  try {
    return await use({ nc, jsm: await jetstreamManager(nc), js: jetstream(nc) })
  } finally {
    await nc.close()
  }
}

/** Seconds as the nanoseconds JetStream takes. */
export const nanos = (seconds: number) => seconds * 1_000_000_000
