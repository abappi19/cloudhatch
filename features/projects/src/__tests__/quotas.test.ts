import { expect, test } from 'vitest'
import { checkQuota, releaseQuota } from '../index'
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
