import { expect, test } from 'vitest'
import { call, orgWithProject, user } from './fixtures'

const signIn = (username: string) => call('POST', '/v1/iam/sessions', { token: '', body: { username, password: 'anything at all here' } })

test('a project admin makes a service account whose token works on its project only', async () => {
  const a = await orgWithProject()
  const b = await orgWithProject()
  const [owner, viewer] = await Promise.all([user(), user()])
  await call('PUT', `/v1/projects/${a.project.id}/members/${owner.id}`, { body: { role: 'admin' } })
  await call('PUT', `/v1/projects/${a.project.id}/members/${viewer.id}`, { body: { role: 'viewer' } })
  const accounts = `/v1/projects/${a.project.id}/service-accounts`

  expect((await call('POST', accounts, { token: viewer.token, body: { name: 'ci', role: 'editor' } })).status).toBe(403)
  const made = await call('POST', accounts, { token: owner.token, body: { name: 'ci', role: 'editor' } })
  expect(made.status).toBe(201)
  expect((await call('POST', accounts, { token: owner.token, body: { name: 'ci', role: 'viewer' } })).status).toBe(409)
  expect((await call('GET', accounts, { token: viewer.token })).body).toMatchObject([{ id: made.body.id, role: 'editor' }])

  const token = (await call('POST', `${accounts}/${made.body.id}/tokens`, { token: owner.token, body: { name: 'pipeline' } })).body.token
  expect((await call('GET', `/v1/projects/${a.project.id}`, { token })).body.role).toBe('editor')
  expect((await call('GET', `/v1/projects/${b.project.id}`, { token })).status).toBe(403)
  expect((await call('GET', `/v1/projects/${b.project.id}/service-accounts/${made.body.id}`)).status).toBe(404)
  expect((await call('PUT', `/v1/projects/${b.project.id}/members/${made.body.id}`, { body: { role: 'admin' } })).status).toBe(404)

  // It can't mint its own credentials, sign in with a password, or show up among the people.
  expect((await call('POST', '/v1/iam/tokens', { token, body: { name: 'more' } })).status).toBe(403)
  expect((await signIn(made.body.username)).status).toBe(401)
  expect((await call('GET', '/v1/iam/users')).body.map((u: { id: string }) => u.id)).not.toContain(made.body.id)
  expect((await call('PUT', `/v1/iam/users/${made.body.id}/password`, { body: { password: 'a long enough password' } })).status).toBe(404)

  const key = (await call('POST', `${accounts}/${made.body.id}/access-keys`, { token: owner.token, body: {} })).body
  expect(key.secret).toBeTruthy()
  expect((await call('GET', `${accounts}/${made.body.id}/access-keys`, { token: owner.token })).body).toMatchObject([{ id: key.id }])

  expect((await call('DELETE', `${accounts}/${made.body.id}`, { token: owner.token })).status).toBe(200)
  expect((await call('GET', `/v1/projects/${a.project.id}`, { token })).status).toBe(401)
})
