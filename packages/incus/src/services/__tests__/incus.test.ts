import { afterAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { IncusError, incus } from '../incus.service'

const socket = join(tmpdir(), `cloudhatch-fake-incus-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })

test('reads the server over the unix socket', async () => {
  expect((await client.server()).api_version).toBe('1.0')
})

test('creates, starts, stops and deletes an instance through operations', async () => {
  const created = await client.instances.create({ name: 'web-1', type: 'virtual-machine', source: { type: 'image', alias: 'debian/12' } })
  expect((await client.operations.wait(created.id)).status).toBe('Success')
  expect(await client.instances.get('web-1')).toMatchObject({ name: 'web-1', type: 'virtual-machine', status: 'Stopped' })

  await client.operations.wait((await client.instances.setState('web-1', { action: 'start' })).id)
  expect((await client.instances.list()).map((i) => [i.name, i.status])).toEqual([['web-1', 'Running']])

  await client.operations.wait((await client.instances.setState('web-1', { action: 'stop' })).id)
  await client.operations.wait((await client.instances.delete('web-1')).id)
  expect(await client.instances.list()).toEqual([])
})

test('keeps to its Incus project', async () => {
  const other = incus({ socket, project: 'prj-other' })
  await other.operations.wait((await other.instances.create({ name: 'db-1', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  expect((await other.instances.list()).map((i) => i.name)).toEqual(['db-1'])
  expect(await client.instances.list()).toEqual([])
})

test('throws IncusError for an error answer and for a failed operation', async () => {
  await expect(client.instances.get('missing')).rejects.toMatchObject({ name: 'IncusError', code: 404, message: 'Instance not found' })
  const bad = await client.instances.create({ name: 'web-2', type: 'container', source: { type: 'image', alias: 'no/such' } })
  await expect(client.operations.wait(bad.id)).rejects.toBeInstanceOf(IncusError)
  await expect(client.operations.wait(bad.id)).rejects.toThrow('Image not found')
})
