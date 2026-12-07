import { expect, test } from 'vitest'
import { call, startStack } from './stack'

const stack = await startStack()

test('the first-run setup makes the admin, who signs in and gets an API token', async () => {
  expect((await call(stack, 'GET', '/v1/setup')).body).toEqual({ done: false, clusterName: null })
  const admin = { username: 'admin', password: 'a-long-enough-password' }
  expect((await call(stack, 'POST', '/v1/setup', { body: { token: 'wrong', admin, clusterName: 'home', roles: ['control', 'compute'] } })).status).toBe(401)
  const setup = await call(stack, 'POST', '/v1/setup', { body: { token: stack.setupToken, admin, clusterName: 'home', roles: ['control', 'compute'] } })
  expect(setup.status).toBe(201)
  expect((await call(stack, 'POST', '/v1/setup', { body: { token: stack.setupToken, admin, clusterName: 'home', roles: ['control'] } })).status).toBe(401)

  const session = await call(stack, 'POST', '/v1/iam/sessions', { body: admin })
  expect(session.status).toBe(200)
  const cookie = session.headers.get('set-cookie')!.split(';')[0]!
  expect((await call(stack, 'GET', '/v1/iam/me', { cookie })).body.user).toMatchObject({ username: 'admin', admin: true })
  const { body: created } = await call(stack, 'POST', '/v1/iam/tokens', { cookie, body: { name: 'e2e' } })
  expect((await call(stack, 'GET', '/v1/iam/me', { token: created.token })).body.user.username).toBe('admin')
})
