import { sql } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { call, drain, project } from './fixtures'

// features/projects keeps the quotas; set a limit straight in its table.
const limit = (resource: string, value: number) =>
  db.run(sql`insert into project_quotas (project_id, resource, "limit") values (${project!.id}, ${resource}, ${value})
    on conflict (project_id, resource) do update set "limit" = excluded."limit"`)
const used = async (resource: string) =>
  (await db.all<{ used: number }>(sql`select used from project_quotas where project_id = ${project!.id} and resource = ${resource}`))[0]?.used ?? 0

test('a service takes its instance, CPUs, memory and disk from the quotas, and gives them back when deleted', async () => {
  await limit('vcpus', 2)
  const { body } = await call('POST', '/managed-services', { name: 'q1', engine: 'valkey', version: '9', size: 'small', subnetId: 'subnet-1', storageGb: 5 })
  expect(body.status, JSON.stringify(body)).toBe('creating')
  await drain()
  expect([await used('instances'), await used('vcpus'), await used('memoryMb'), await used('diskGb')]).toEqual([1, 1, 1024, 5])

  expect((await call('POST', `/managed-services/${body.id}/resize`, { size: 'large' })).status).toBe(403)
  expect((await call('POST', `/managed-services/${body.id}/resize`, { size: 'medium' })).status).toBe(202)
  await drain()
  expect(await used('vcpus')).toBe(2)
  expect((await call('POST', '/managed-services', { name: 'q2', engine: 'valkey', version: '9', size: 'small', subnetId: 'subnet-1' })).status).toBe(403)
  expect(await used('instances')).toBe(1) // the failed create took nothing

  await call('DELETE', `/managed-services/${body.id}`)
  await drain()
  expect([await used('instances'), await used('vcpus'), await used('memoryMb'), await used('diskGb')]).toEqual([0, 0, 0, 0])
})
