import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { newNodeKey } from '@cloudhatch/protocol/node-key'
import { joinToken } from '@cloudhatch/protocol'
import { joinListener, nodesFeature } from '../index'

/** The feature behind the guard, as the API mounts it. The admin token is the one @cloudhatch/testing/setup sets. */
export const app = new Elysia().use(guard).use(nodesFeature)
export const ADMIN = { authorization: 'Bearer test-admin-token' }

export const call = (method: string, path: string, { headers = {}, body }: { headers?: Record<string, string>; body?: unknown } = {}) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

/** A call to the join listener, as a joining node makes it. */
export const joinCall = (path: string, body?: unknown) =>
  joinListener.handle(
    new Request(
      `http://localhost${path}`,
      body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    ),
  )

/** Makes a join token as the admin and joins with it as `name`, with a key and certificate request of its own. */
export async function joinAs(name: string) {
  const { token } = await (await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: {} })).json()
  const { key, csr } = await newNodeKey(name)
  const res = await joinCall('/v1/nodes/join', { secret: joinToken.decode(token).secret, name, csr })
  return { key, ...((await res.json()) as { nodeId: string; secret: string; certificate: string; ca: string; agentUrl: string }) }
}
