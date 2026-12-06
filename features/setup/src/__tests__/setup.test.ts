import { expect, test } from 'vitest'
import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createUser, iam } from '@cloudhatch/feature-iam'
import { issueSetupToken, setup } from '../index'

const app = new Elysia().use(guard).use(iam).use(setup)
const call = async (method: string, path: string, body?: unknown, cookie?: string) => {
  const headers: Record<string, string> = body ? { 'content-type': 'application/json' } : {}
  if (cookie) headers.cookie = cookie
  const res = await app.handle(new Request(`http://localhost${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }))
  return { status: res.status, body: await res.json().catch(() => null), setCookie: res.headers.get('set-cookie') }
}
const input = { admin: { username: 'root', password: 'a long enough password' }, clusterName: 'home', roles: ['control', 'compute'] }

// One file, one database: these run in order, from a cluster that isn't set up to one that is.
test('a wrong token is refused, and only the latest token printed works', async () => {
  expect((await call('GET', '/v1/setup')).body).toEqual({ done: false, clusterName: null })
  const first = (await issueSetupToken())!
  await issueSetupToken()
  expect((await call('POST', '/v1/setup', { ...input, token: 'wrong' })).status).toBe(401)
  expect((await call('POST', '/v1/setup', { ...input, token: first })).status).toBe(401)
  expect((await call('POST', '/v1/setup', { ...input, token: first, roles: ['cook'] })).status).toBe(422)
})

test('a taken username fails the setup, which stays open', async () => {
  await createUser({ username: 'taken', password: 'a long enough password' })
  const token = (await issueSetupToken())!
  expect((await call('POST', '/v1/setup', { ...input, admin: { ...input.admin, username: 'taken' }, token })).status).toBe(409)
  expect((await call('GET', '/v1/setup')).body.done).toBe(false)
})

test('the token sets up the cluster once, and then is dead', async () => {
  const token = (await issueSetupToken())!
  const done = await call('POST', '/v1/setup', { ...input, token })
  expect(done.status).toBe(201)
  expect(done.body.admin).toMatchObject({ username: 'root', admin: true })
  expect(done.body.project.name).toBe('default')
  expect(done.setCookie).toMatch(/HttpOnly/)
  const me = await call('GET', '/v1/iam/me', undefined, done.setCookie!.split(';')[0])
  expect(me.body.principal).toMatchObject({ id: done.body.admin.id, via: 'session' })
  expect((await call('GET', '/v1/setup')).body).toEqual({ done: true, clusterName: 'home' })

  expect((await call('POST', '/v1/setup', { ...input, token })).status).toBe(401)
  expect(await issueSetupToken()).toBeUndefined()

  const signIn = await call('POST', '/v1/iam/sessions', { username: 'root', password: input.admin.password })
  expect(signIn.body).toMatchObject({ username: 'root', admin: true })
})
