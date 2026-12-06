import { afterAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incus } from '../incus.service'

const socket = join(tmpdir(), `cloudhatch-fake-incus-storage-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })
const volumes = client.storage('default').volumes

test('creates, resizes, snapshots, restores and deletes a block volume', async () => {
  await volumes.create({ name: 'vol-1', content_type: 'block', config: { size: '10GiB' } })
  const snapshots = volumes.snapshots('vol-1')
  await client.operations.wait((await snapshots.create('snap-1')).id)
  await volumes.update('vol-1', { config: { size: '20GiB' } })
  expect((await volumes.get('vol-1')).config.size).toBe('20GiB')

  await volumes.update('vol-1', { restore: 'snap-1' })
  expect((await volumes.get('vol-1')).config.size).toBe('10GiB')
  expect((await snapshots.list()).map((s) => s.name)).toEqual(['snap-1'])
  await client.operations.wait((await snapshots.delete('snap-1')).id)

  await volumes.delete('vol-1')
  expect(await volumes.list()).toEqual([])
  await expect(client.storage('missing').volumes.list()).rejects.toMatchObject({ code: 404 })
})

test('attaches a volume to an instance and refuses to delete it while attached', async () => {
  await volumes.create({ name: 'data', content_type: 'block', config: { size: '1GiB' } })
  await client.operations.wait((await client.instances.create({ name: 'vm-1', type: 'virtual-machine', source: { type: 'image', alias: 'debian/12' } })).id)
  const vm = await client.instances.get('vm-1')
  const disk = { type: 'disk', pool: 'default', source: 'data' }
  await client.operations.wait((await client.instances.replace('vm-1', { ...vm, devices: { ...vm.devices, data: disk } })).id)
  expect((await volumes.get('data')).used_by).toEqual(['/1.0/instances/vm-1'])
  await expect(volumes.delete('data')).rejects.toMatchObject({ code: 400 })

  await client.operations.wait((await client.instances.replace('vm-1', { ...vm, devices: {} })).id)
  await volumes.delete('data')
})

test('snapshots an instance, restores it and deletes the snapshot', async () => {
  await client.operations.wait(
    (await client.instances.create({ name: 'vm-2', type: 'virtual-machine', source: { type: 'image', alias: 'debian/12' }, config: { 'limits.cpu': '1' } })).id,
  )
  const snapshots = client.instances.snapshots('vm-2')
  await client.operations.wait((await snapshots.create('before')).id)
  await client.operations.wait((await client.instances.update('vm-2', { config: { 'limits.cpu': '4' } })).id)
  await client.operations.wait((await client.instances.restore('vm-2', 'before')).id)
  expect((await client.instances.get('vm-2')).config['limits.cpu']).toBe('1')
  expect((await snapshots.list()).map((s) => s.name)).toEqual(['before'])
  await expect(client.operations.wait((await client.instances.restore('vm-2', 'missing')).id)).rejects.toThrow('Snapshot not found')
  await client.operations.wait((await snapshots.delete('before')).id)
  expect(await snapshots.list()).toEqual([])
})
