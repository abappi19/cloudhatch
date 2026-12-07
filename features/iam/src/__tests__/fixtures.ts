import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createUser, iam } from '../index'

export const app = new Elysia().use(guard).use(iam)

/** Calls the app as the admin token (default), a bearer token, or a session cookie. */
export const call = async (method: string, path: string, opts: { token?: string | null; cookie?: string; body?: unknown } = {}) => {
  const headers: Record<string, string> = {}
  const token = opts.token === undefined ? 'test-admin-token' : opts.token
  if (token) headers.authorization = `Bearer ${token}`
  // As a browser on the console's own page sends it.
  if (opts.cookie) Object.assign(headers, { cookie: `cloudhatch_session=${opts.cookie}`, origin: 'http://localhost', host: 'localhost' })
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const res = await app.handle(
    new Request(`http://localhost${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
  )
  return { status: res.status, body: await res.json().catch(() => null), setCookie: res.headers.get('set-cookie') }
}

let n = 0
/** A new user with a password, and a session cookie for them. */
export const signedIn = async (admin = false) => {
  const username = `user${++n}`
  const password = 'correct horse battery'
  const user = (await createUser({ username, password, admin }))!
  const res = await call('POST', '/v1/iam/sessions', { token: null, body: { username, password } })
  const cookie = res.setCookie!.match(/cloudhatch_session=([^;]+)/)![1]!
  return { user, username, password, cookie }
}
