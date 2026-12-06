import { eq } from 'drizzle-orm'
import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { call, drain, execs, psql } from './fixtures'

const { body: pg } = await call('POST', '/managed-services', { name: 'app', engine: 'postgresql', version: '16', size: 'small', subnetId: 'subnet-1' })
await drain()
const lastSql = () => execs.at(-1)!.script

test('creates, lists and drops databases', async () => {
  expect((await call('POST', `/managed-services/${pg.id}/databases`, { name: 'shop', owner: 'app_user' })).body).toEqual({ name: 'shop', owner: 'app_user' })
  expect(lastSql()).toContain(`'create database "shop" owner "app_user"'`)
  psql.rows = 'shop|app_user\nblog|admin\n'
  expect((await call('GET', `/managed-services/${pg.id}/databases`)).body).toEqual([
    { name: 'shop', owner: 'app_user' },
    { name: 'blog', owner: 'admin' },
  ])
  expect((await call('DELETE', `/managed-services/${pg.id}/databases/shop`)).status).toBe(204)
  expect(lastSql()).toContain(`'drop database "shop" with (force)'`)
})

test('creates a user and resets its password, shown once and never logged', async () => {
  const created = (await call('POST', `/managed-services/${pg.id}/users`, { name: 'app_user' })).body
  expect(created.password).toMatch(/^[\w-]{32}$/)
  const reset = (await call('POST', `/managed-services/${pg.id}/users/app_user/password`)).body
  expect(reset.password).not.toBe(created.password)
  expect(lastSql()).toMatch(/'alter role "app_user" password '\\''SCRAM-SHA-256\$4096:/)
  expect(execs.map((e) => e.script).join()).not.toContain(created.password)
  expect(lastSql()).not.toContain(reset.password)
  const log = JSON.stringify(await db.select().from(activity).where(eq(activity.resourceId, pg.id)))
  expect(log).toContain('managed.user.password')
  expect(log).not.toContain(reset.password)
  expect((await call('DELETE', `/managed-services/${pg.id}/users/app_user`)).status).toBe(204)
})

test('refuses names that need quoting, other engines, and what PostgreSQL refuses', async () => {
  expect((await call('POST', `/managed-services/${pg.id}/databases`, { name: 'x"; drop' })).status).toBe(422)
  psql.exitCode = 1
  expect((await call('POST', `/managed-services/${pg.id}/users`, { name: 'taken' })).status).toBe(409)
  psql.exitCode = 0
  const { body: cache } = await call('POST', '/managed-services', { name: 'cache', engine: 'valkey', version: '9', size: 'small', subnetId: 'subnet-1' })
  await drain()
  expect((await call('GET', `/managed-services/${cache.id}/databases`)).status).toBe(400)
})
