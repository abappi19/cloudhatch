import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createUser, iam } from '@cloudhatch/feature-iam'
import { projects } from '../index'

export const app = new Elysia().use(guard).use(iam).use(projects)

/** Calls the app as the admin token (default) or a user's API token. */
export const call = async (method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
  const headers: Record<string, string> = { authorization: `Bearer ${opts.token ?? 'test-admin-token'}` }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const res = await app.handle(
    new Request(`http://localhost${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
  )
  return { status: res.status, body: await res.json().catch(() => null) }
}

let n = 0
/** A new user and an API token for them. */
export const user = async () => {
  const username = `member${++n}`
  const password = 'correct horse battery'
  const created = (await createUser({ username, password }))!
  const signIn = await app.handle(
    new Request('http://localhost/v1/iam/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  )
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!
  const made = await app.handle(
    new Request('http://localhost/v1/iam/tokens', {
      method: 'POST',
      headers: { cookie, origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'test' }),
    }),
  )
  return { id: created.id, token: (await made.json()).token as string }
}

/** A new org with one project in it, made by the admin token. */
export const orgWithProject = async () => {
  const org = (await call('POST', '/v1/orgs', { body: { name: `org-${++n}` } })).body
  const project = (await call('POST', `/v1/orgs/${org.id}/projects`, { body: { name: 'web' } })).body
  return { org, project }
}
