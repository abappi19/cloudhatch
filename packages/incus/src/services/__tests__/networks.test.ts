import { afterAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incus } from '../incus.service'

const socket = join(tmpdir(), `cloudhatch-fake-incus-net-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })

test('creates, updates and deletes a network, its forwards and an ACL', async () => {
  await client.networks.create({ name: 'chnet1', type: 'bridge', config: { 'ipv4.address': '10.0.1.1/24' } })
  await client.networks.update('chnet1', { name: 'chnet1', type: 'bridge', config: { 'ipv4.address': '10.0.1.1/24', 'ipv4.nat': 'true' } })
  expect(await client.networks.get('chnet1')).toMatchObject({ name: 'chnet1', config: { 'ipv4.nat': 'true' } })

  const forwards = client.networks.forwards('chnet1')
  await forwards.create({ listen_address: '203.0.113.5', config: { target_address: '10.0.1.10' }, ports: [] })
  expect((await forwards.list()).map((f) => f.listen_address)).toEqual(['203.0.113.5'])
  await expect(client.networks.delete('chnet1')).rejects.toMatchObject({ code: 400 })
  await forwards.delete('203.0.113.5')
  await client.networks.delete('chnet1')
  await expect(client.networks.get('chnet1')).rejects.toMatchObject({ code: 404 })

  await client.networkAcls.create({ name: 'sg-1', ingress: [{ action: 'allow', state: 'enabled', protocol: 'tcp', destination_port: '22' }], egress: [] })
  expect((await client.networkAcls.get('sg-1')).ingress).toHaveLength(1)
  await client.networkAcls.delete('sg-1')
  expect(await client.networkAcls.list()).toEqual([])
})
