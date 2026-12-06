import { and, eq } from 'drizzle-orm'
import { expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { call, drain, stored } from './fixtures'

const DAY_MS = 24 * 60 * 60_000

/** Moves the clock to the queued daily backup and runs it. */
async function nextDay(id: string) {
  const job = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.resourceId, id), eq(jobs.kind, 'managed.backup'), eq(jobs.status, 'queued')))
    .get()
  vi.setSystemTime(job!.runAt.getTime() + 1)
  await drain()
}

test('keeps the newest daily backups and drops the rest, from storage too', async () => {
  const { body } = await call('POST', '/managed-services', {
    name: 'kept',
    engine: 'postgresql',
    version: '17',
    size: 'small',
    subnetId: 'subnet-1',
    keepBackups: 2,
  })
  expect(body).toMatchObject({ keepBackups: 2, keepDays: null })
  await drain()
  for (let day = 0; day < 4; day++) await nextDay(body.id)
  const backups = (await call('GET', `/managed-services/${body.id}/backups`)).body
  expect(backups).toHaveLength(2)
  expect([...stored.keys()].filter((key) => key.includes(body.id))).toHaveLength(2)
})

test('keepDays keeps those younger than it too', async () => {
  const [service] = (await call('GET', '/managed-services')).body
  expect((await call('PATCH', `/managed-services/${service.id}`, { keepBackups: 1, keepDays: 3 })).body).toMatchObject({ keepBackups: 1, keepDays: 3 })
  for (let day = 0; day < 3; day++) await nextDay(service.id)
  const ages = (await call('GET', `/managed-services/${service.id}/backups`)).body.map((b: { createdAt: string }) => Date.now() - Date.parse(b.createdAt))
  expect(ages.every((age: number) => age < 3 * DAY_MS)).toBe(true)
  expect(ages.length).toBe(3)
})
