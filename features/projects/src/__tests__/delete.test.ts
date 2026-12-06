import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { runOne } from '@cloudhatch/jobs'
import { projectQuotas } from '../db/projects.schema'
import { can, checkQuota, projectJobs, registerProjectHooks } from '../index'
import { call, orgWithProject, user } from './fixtures'

test('a deleted project leaves every list, answers 404 and allows nothing', async () => {
  const { org, project } = await orgWithProject()
  const member = await user()
  await call('PUT', `/v1/projects/${project.id}/members/${member.id}`, { body: { role: 'admin' } })
  expect((await call('DELETE', `/v1/projects/${project.id}`, { token: member.token })).status).toBe(403)
  expect((await call('DELETE', `/v1/orgs/${org.id}`)).status).toBe(409)

  expect((await call('DELETE', `/v1/projects/${project.id}`)).status).toBe(202)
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

test('deleting a project runs every feature cleanup once, through a restart, and zeroes its quota use', async () => {
  const { project } = await orgWithProject()
  const ran: string[] = []
  let failOnce = true
  registerProjectHooks({
    name: 'widgets',
    onProjectDelete: async (id) => {
      ran.push(`widgets ${id}`)
    },
  })
  registerProjectHooks({
    name: 'gadgets',
    onProjectDelete: async (id) => {
      if (failOnce) {
        failOnce = false
        throw new Error('gadget server down')
      }
      ran.push(`gadgets ${id}`)
    },
  })
  expect(await checkQuota(project.id, 'instances', 3)).toBe(true)

  const { body } = await call('DELETE', `/v1/projects/${project.id}`)
  // Run jobs until none is left, the way the worker does, retrying a failed step at once.
  for (let i = 0; i < 20; i++) if (!(await runOne(projectJobs, 'test'))) await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.status, 'queued'))
  const [job] = await db.select().from(jobs).where(eq(jobs.id, body.jobId))
  expect(job!.status).toBe('done')
  expect(ran.filter((line) => line.endsWith(project.id))).toEqual([`widgets ${project.id}`, `gadgets ${project.id}`])
  const [quota] = await db.select().from(projectQuotas).where(eq(projectQuotas.projectId, project.id))
  expect(quota!.used).toBe(0)
})
