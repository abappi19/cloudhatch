import { expect, test } from 'vitest'
import { Elysia } from 'elysia'
import { guard } from '../guard.middleware'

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
