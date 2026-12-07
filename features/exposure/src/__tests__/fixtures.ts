import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createUser, iam } from '@cloudhatch/feature-iam'
import { exposureFeature } from '../index'

export const app = new Elysia()
  .use(guard)
  .use(iam)
  .use(exposureFeature)
  .get('/v1/ping', () => 'pong')

export const call = async (method: string, path: string, opts: { token?: string; body?: unknown; url?: string } = {}) => {
  const headers: Record<string, string> = { authorization: `Bearer ${opts.token ?? 'test-admin-token'}` }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const res = await app.handle(
    new Request(`${opts.url ?? 'http://localhost'}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
  )
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) }
}

let n = 0
/** A new user (a cluster admin by default) with an API token. */
export const user = async (admin = true) => {
  const username = `exp${++n}`
  const created = (await createUser({ username, password: 'correct horse battery', admin }))!
  const signIn = await app.handle(
    new Request('http://localhost/v1/iam/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: 'correct horse battery' }),
    }),
  )
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!
  const made = await app.handle(
    new Request('http://localhost/v1/iam/tokens', {
      method: 'POST',
      headers: { cookie, origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json' },
      body: '{"name":"t"}',
    }),
  )
  return { id: created.id, token: (await made.json()).token as string, cookie }
}
