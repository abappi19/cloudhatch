import { expect, test } from 'vitest'
import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../index'
import { app as base, call, orgWithProject, user } from './fixtures'

// A feature's routes, as another feature would write them.
base.use(
  new Elysia({ prefix: '/v1/projects/:project/widgets' })
    .use(guard)
    .use(projectScope('widget'))
    .get('', ({ projectId }) => ({ projectId }))
    .post('', ({ projectId }) => ({ made: projectId })),
)

test('projectScope: 404 for an unknown or deleted project, then reads for viewers and changes for editors', async () => {
  const { project } = await orgWithProject()
  const [viewer, editor, outsider] = await Promise.all([user(), user(), user()])
  await call('PUT', `/v1/projects/${project.id}/members/${viewer.id}`, { body: { role: 'viewer' } })
  await call('PUT', `/v1/projects/${project.id}/members/${editor.id}`, { body: { role: 'editor' } })
  const widgets = `/v1/projects/${project.id}/widgets`

  expect((await call('GET', '/v1/projects/prj-nope/widgets')).status).toBe(404)
  expect((await call('GET', widgets, { token: outsider.token })).status).toBe(403)
  expect((await call('GET', widgets, { token: viewer.token })).body).toEqual({ projectId: project.id })
  expect((await call('POST', widgets, { token: viewer.token })).status).toBe(403)
  expect((await call('POST', widgets, { token: editor.token })).body).toEqual({ made: project.id })

  await call('DELETE', `/v1/projects/${project.id}`)
  expect((await call('POST', widgets, { token: editor.token })).status).toBe(404)
})
