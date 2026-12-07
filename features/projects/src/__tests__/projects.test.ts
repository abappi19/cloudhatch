import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { call, orgWithProject, user } from './fixtures'

test('a cluster admin adds and renames orgs and projects, and each change is in the activity log', async () => {
  const { org, project } = await orgWithProject()
  expect(project).toMatchObject({ orgId: org.id, name: 'web' })
  expect((await call('POST', '/v1/orgs', { body: { name: org.name } })).status).toBe(409)
  expect((await call('POST', `/v1/orgs/${org.id}/projects`, { body: { name: 'web' } })).status).toBe(409)
  expect((await call('POST', '/v1/orgs', { body: { name: 'Not Valid' } })).status).toBe(422)
  expect((await call('POST', '/v1/orgs/org-nope/projects', { body: { name: 'web' } })).status).toBe(404)

  expect((await call('PATCH', `/v1/orgs/${org.id}`, { body: { name: `${org.name}-x` } })).body.name).toBe(`${org.name}-x`)
  expect((await call('PATCH', `/v1/projects/${project.id}`, { body: { name: 'api' } })).body.name).toBe('api')
  expect((await call('GET', `/v1/orgs/${org.id}/projects`)).body.map((p: { name: string }) => p.name)).toEqual(['api'])

  const log = await db.select().from(activity).where(eq(activity.projectId, project.id))
  expect(log.map((row) => row.action)).toEqual(['project.create', 'project.update'])
})

test('a user sees only the orgs and projects they have a role in', async () => {
  const a = await orgWithProject()
  const b = await orgWithProject()
  const member = await user()
  await call('PUT', `/v1/projects/${a.project.id}/members/${member.id}`, { body: { role: 'viewer' } })
  const as = { token: member.token }

  expect((await call('GET', '/v1/orgs', as)).body.map((o: { id: string }) => o.id)).toEqual([a.org.id])
  expect((await call('GET', '/v1/projects', as)).body.map((p: { id: string }) => p.id)).toEqual([a.project.id])
  expect((await call('GET', `/v1/projects/${a.project.id}`, as)).body.role).toBe('viewer')
  expect((await call('GET', `/v1/projects/${b.project.id}`, as)).status).toBe(403)
  expect((await call('GET', `/v1/orgs/${b.org.id}`, as)).status).toBe(404)
  expect((await call('GET', `/v1/orgs/${b.org.id}/projects`, as)).status).toBe(404)
  expect((await call('POST', '/v1/orgs', { ...as, body: { name: 'mine' } })).status).toBe(403)
})

test('only a project admin manages members, and a viewer cannot rename the project', async () => {
  const { project } = await orgWithProject()
  const [owner, viewer, newcomer] = await Promise.all([user(), user(), user()])
  await call('PUT', `/v1/projects/${project.id}/members/${owner.id}`, { body: { role: 'admin' } })
  await call('PUT', `/v1/projects/${project.id}/members/${viewer.id}`, { body: { role: 'viewer' } })

  expect((await call('PUT', `/v1/projects/${project.id}/members/${newcomer.id}`, { token: viewer.token, body: { role: 'admin' } })).status).toBe(403)
  expect((await call('PATCH', `/v1/projects/${project.id}`, { token: viewer.token, body: { name: 'x' } })).status).toBe(403)
  expect((await call('PUT', `/v1/projects/${project.id}/members/${newcomer.id}`, { token: owner.token, body: { role: 'editor' } })).status).toBe(200)
  expect((await call('PUT', `/v1/projects/${project.id}/members/usr-nope`, { token: owner.token, body: { role: 'editor' } })).status).toBe(404)
  expect((await call('PUT', `/v1/projects/${project.id}/members/${newcomer.id}`, { token: owner.token, body: { role: 'root' } })).status).toBe(422)

  const members = (await call('GET', `/v1/projects/${project.id}/members`, { token: viewer.token })).body
  expect(members.map((m: { role: string }) => m.role).sort()).toEqual(['admin', 'editor', 'viewer'])
  expect((await call('DELETE', `/v1/projects/${project.id}/members/${newcomer.id}`, { token: owner.token })).status).toBe(200)
  expect((await call('GET', `/v1/projects/${project.id}`, { token: newcomer.token })).status).toBe(403)
})
