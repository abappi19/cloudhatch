import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { nodesFeature } from '../index'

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

/** Makes a join token as the admin and joins with it as `name`. */
export async function joinAs(name: string) {
  const { token } = await (await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: {} })).json()
  const res = await call('POST', '/v1/nodes/join', { body: { secret: token.split('.')[1], name } })
  return (await res.json()) as { nodeId: string; secret: string }
}
