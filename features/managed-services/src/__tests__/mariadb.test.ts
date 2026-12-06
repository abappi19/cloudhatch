import { expect, test } from 'vitest'
import { mysqlPasswordHash } from '@cloudhatch/managed'
import { call, drain, execs, fake, psql } from './fixtures'

const { body: db } = await call('POST', '/managed-services', { name: 'shop', engine: 'mariadb', version: '11.8', size: 'small', subnetId: 'subnet-1' })
await drain()
const last = () => execs.at(-1)!

test('starts MariaDB with its admin made by a first-start script, checked over TCP', async () => {
  expect((await call('GET', `/managed-services/${db.id}`)).body).toMatchObject({ status: 'available', port: 3306 })
  expect(fake.files.get(`${db.id}:/docker-entrypoint-initdb.d/cloudhatch-admin.sql`)).toBe("GRANT ALL PRIVILEGES ON *.* TO 'admin'@'%' WITH GRANT OPTION;\n")
  const { password, url } = (await call('GET', `/managed-services/${db.id}/credentials`)).body
  expect(url).toMatch(/^mysql:\/\/admin:[\w-]+@10\.0\.0\.\d+:3306$/)
  const ping = execs.find((e) => e.instance === db.id && e.script.includes("'ping'"))!
  expect(ping.env).toEqual({ MYSQL_PWD: password })
  expect(ping.script).not.toContain(password)
})

test('databases and users through the same API, passwords only as hashes', async () => {
  expect((await call('POST', `/managed-services/${db.id}/databases`, { name: 'orders', owner: 'app' })).status).toBe(201)
  expect(last().script).toContain("create database `orders`; grant all privileges on `orders`.* to '\\''app'\\''@'\\''%'\\''")
  psql.rows = 'orders\tadmin\n'
  expect((await call('GET', `/managed-services/${db.id}/databases`)).body).toEqual([{ name: 'orders', owner: 'admin' }])
  const user = (await call('POST', `/managed-services/${db.id}/users`, { name: 'app' })).body
  expect(last().script).toContain(mysqlPasswordHash(user.password))
  expect(last().script).not.toContain(user.password)
})

test('backs up with mariadb-dump to the backup store', async () => {
  expect((await call('POST', `/managed-services/${db.id}/backups`)).status).toBe(202)
  await drain()
  expect(last().script).toContain("'mariadb-dump'")
  expect((await call('GET', `/managed-services/${db.id}/backups`)).body).toHaveLength(1)
})
