import { expect, test } from 'vitest'
import { can } from '../index'
import { call, orgWithProject, user } from './fixtures'

test('a deleted project leaves every list, answers 404 and allows nothing', async () => {
  const { org, project } = await orgWithProject()
  const member = await user()
  await call('PUT', `/v1/projects/${project.id}/members/${member.id}`, { body: { role: 'admin' } })
  expect((await call('DELETE', `/v1/projects/${project.id}`, { token: member.token })).status).toBe(403)
  expect((await call('DELETE', `/v1/orgs/${org.id}`)).status).toBe(409)

  expect((await call('DELETE', `/v1/projects/${project.id}`)).status).toBe(200)
  expect((await call('GET', `/v1/projects/${project.id}`)).status).toBe(404)
  expect((await call('GET', `/v1/projects/${project.id}/members`)).status).toBe(404)
  expect((await call('GET', '/v1/projects')).body.map((p: { id: string }) => p.id)).not.toContain(project.id)
  expect((await call('GET', '/v1/orgs', { token: member.token })).body).toEqual([])
  expect(await can({ kind: 'admin', id: 'admin' }, project.id, 'instance.create')).toBe(false)
  expect((await call('POST', `/v1/orgs/${org.id}/projects`, { body: { name: project.name } })).status).toBe(409)
})

test('an org with no projects left can be deleted, and then is gone', async () => {
  const { org, project } = await orgWithProject()
  await call('DELETE', `/v1/projects/${project.id}`)
  expect((await call('DELETE', `/v1/orgs/${org.id}`)).status).toBe(200)
  expect((await call('GET', `/v1/orgs/${org.id}`)).status).toBe(404)
  expect((await call('DELETE', `/v1/orgs/${org.id}`)).status).toBe(404)
  expect((await call('POST', `/v1/orgs/${org.id}/projects`, { body: { name: 'again' } })).status).toBe(404)
})
