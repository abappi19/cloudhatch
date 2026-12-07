import { expect, test, vi } from 'vitest'
import { Elysia } from 'elysia'
import { authenticators, guard, isOpen, openRoutes } from '../guard.middleware'

// The token is the one @cloudhatch/testing/setup sets.
const app = new Elysia()
  .use(guard)
  .get('/health', () => 'ok')
  .get('/v1/whoami', ({ principal }) => principal)
const get = (path: string, token?: string) => app.handle(new Request(`http://localhost${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }))

test('open paths answer without a token', async () => {
  expect((await get('/health')).status).toBe(200)
})

test('every other path needs the admin token', async () => {
  expect((await get('/v1/whoami')).status).toBe(401)
  expect((await get('/v1/whoami', 'wrong-token')).status).toBe(401)
  const res = await get('/v1/whoami', 'test-admin-token')
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ kind: 'admin', id: 'admin' })
})

test('features add open routes and sign-in methods', async () => {
  openRoutes.add('GET /v1/whoami')
  expect((await get('/v1/whoami')).status).toBe(200)
  openRoutes.delete('GET /v1/whoami')
  openRoutes.add('GET /v1/who*') // not a /* entry: no prefix match
  openRoutes.add('GET /v1/open/*')
  expect((await get('/v1/whoami')).status).toBe(401)
  expect(isOpen('GET', '/v1/open/abc')).toBe(true)
  expect(isOpen('POST', '/v1/open/abc')).toBe(false)
  expect(isOpen('GET', '/v1/opener')).toBe(false)
  authenticators.push((request) =>
    request.headers.get('authorization') === 'Bearer user-token' ? { kind: 'user', id: 'usr-1', admin: false, via: 'token', credentialId: 'tok-1' } : undefined,
  )
  expect(await (await get('/v1/whoami', 'user-token')).json()).toMatchObject({ kind: 'user', id: 'usr-1' })
  expect((await get('/v1/whoami', 'other-token')).status).toBe(401)
})

test('without CLOUDHATCH_ADMIN_TOKEN no bearer token signs in as the admin', async () => {
  const saved = process.env.CLOUDHATCH_ADMIN_TOKEN
  delete process.env.CLOUDHATCH_ADMIN_TOKEN
  vi.resetModules()
  try {
    const { guard: fresh } = await import('../guard.middleware')
    const open = new Elysia().use(fresh).get('/v1/whoami', ({ principal }) => principal)
    const res = await open.handle(new Request('http://localhost/v1/whoami', { headers: { authorization: 'Bearer test-admin-token' } }))
    expect(res.status).toBe(401)
  } finally {
    process.env.CLOUDHATCH_ADMIN_TOKEN = saved
  }
})
