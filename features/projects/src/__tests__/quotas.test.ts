import { expect, test } from 'vitest'
import { checkQuota, registerProjectHooks, releaseQuota } from '../index'
import { call, orgWithProject, user } from './fixtures'

test('checkQuota takes from the limit until it is used up, and releaseQuota gives it back', async () => {
  const { project } = await orgWithProject()
  expect(await checkQuota(project.id, 'vcpus', 64)).toBe(true) // no limit yet
  expect((await call('PUT', `/v1/projects/${project.id}/quotas/vcpus`, { body: { limit: 68 } })).status).toBe(200)

  expect(await checkQuota(project.id, 'vcpus', 4)).toBe(true)
  expect(await checkQuota(project.id, 'vcpus', 1)).toBe(false)
  await releaseQuota(project.id, 'vcpus', 2)
  expect(await checkQuota(project.id, 'vcpus', 2)).toBe(true)

  const quotas = (await call('GET', `/v1/projects/${project.id}/quotas`)).body
  expect(quotas.find((q: { resource: string }) => q.resource === 'vcpus')).toEqual({ resource: 'vcpus', limit: 68, used: 68 })
  expect(quotas.find((q: { resource: string }) => q.resource === 'buckets')).toEqual({ resource: 'buckets', limit: null, used: 0 })

  await call('PUT', `/v1/projects/${project.id}/quotas/vcpus`, { body: { limit: null } })
  expect(await checkQuota(project.id, 'vcpus', 100)).toBe(true)
})

test('two requests for the last of a quota: only one gets it', async () => {
  const { project } = await orgWithProject()
  await call('PUT', `/v1/projects/${project.id}/quotas/instances`, { body: { limit: 1 } })
  expect((await Promise.all([checkQuota(project.id, 'instances', 1), checkQuota(project.id, 'instances', 1)])).sort()).toEqual([false, true])
})

test('only a cluster admin sets quotas, members read them, and a deleted project gets none', async () => {
  const { project } = await orgWithProject()
  const owner = await user()
  await call('PUT', `/v1/projects/${project.id}/members/${owner.id}`, { body: { role: 'admin' } })
  expect((await call('PUT', `/v1/projects/${project.id}/quotas/diskGb`, { token: owner.token, body: { limit: 1000 } })).status).toBe(403)
  expect((await call('PUT', `/v1/projects/${project.id}/quotas/cpus`, { body: { limit: 1 } })).status).toBe(422)
  expect((await call('GET', `/v1/projects/${project.id}/quotas`, { token: owner.token })).status).toBe(200)

  await call('DELETE', `/v1/projects/${project.id}`)
  expect(await checkQuota(project.id, 'buckets', 1)).toBe(false)
})

test('reconcile recounts use from the features that count it, and only a cluster admin may run it', async () => {
  const { project } = await orgWithProject()
  registerProjectHooks({ name: 'counter-a', countUsage: async (id) => (id === project.id ? { instances: 2, vcpus: 4 } : {}) })
  registerProjectHooks({ name: 'counter-b', countUsage: async (id) => (id === project.id ? { vcpus: 1 } : {}) })
  await checkQuota(project.id, 'instances', 9) // drifted
  await checkQuota(project.id, 'buckets', 3) // nobody counts buckets: left alone

  const owner = await user()
  await call('PUT', `/v1/projects/${project.id}/members/${owner.id}`, { body: { role: 'admin' } })
  expect((await call('POST', `/v1/projects/${project.id}/quotas/reconcile`, { token: owner.token })).status).toBe(403)
  const used = Object.fromEntries(
    (await call('POST', `/v1/projects/${project.id}/quotas/reconcile`)).body.map((q: { resource: string; used: number }) => [q.resource, q.used]),
  )
  expect(used).toMatchObject({ instances: 2, vcpus: 5, buckets: 3 })
})

test('a quota is set over real HTTP too, where Bun routes and its params object is fixed', async () => {
  const { app } = await import('./fixtures')
  const { project } = await orgWithProject()
  app.listen(0)
  const res = await fetch(`http://localhost:${app.server!.port}/v1/projects/${project.id}/quotas/instances`, {
    method: 'PUT',
    headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
    body: JSON.stringify({ limit: 0 }),
  })
  app.server!.stop(true)
  expect(res.status).toBe(200)
  expect(await checkQuota(project.id, 'instances', 1)).toBe(false)
})
