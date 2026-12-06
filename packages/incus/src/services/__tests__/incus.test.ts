import { afterAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { IncusError, incus } from '../incus.service'

const socket = join(tmpdir(), `cloudhatch-fake-incus-${process.pid}.sock`)
const fake = startFakeIncus(socket, {
  exec: (_, command, environment) => ({ return: command[0] === 'false' ? 1 : 0, stdout: `${command.join(' ')} ${environment.GREETING ?? ''}` }),
})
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

test('resizes an instance, reads its console log, and makes an image from it', async () => {
  await client.operations.wait((await client.instances.create({ name: 'app-1', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  await client.operations.wait((await client.instances.update('app-1', { config: { 'limits.cpu': '2' }, devices: { root: { size: '40GiB' } } })).id)
  expect(await client.instances.get('app-1')).toMatchObject({ config: { 'limits.cpu': '2' }, devices: { root: { size: '40GiB' } } })
  expect(await client.instances.consoleLog('app-1')).toContain('login:')
  await expect(client.instances.consoleLog('missing')).rejects.toMatchObject({ code: 404 })

  const published = await client.operations.wait((await client.images.publish('app-1')).id)
  const fingerprint = String(published.metadata?.fingerprint)
  await client.operations.wait((await client.instances.create({ name: 'app-2', type: 'container', source: { type: 'image', fingerprint } })).id)
  await client.operations.wait((await client.images.delete(fingerprint)).id)
  await expect(client.images.delete(fingerprint)).rejects.toMatchObject({ code: 404 })
})

test('runs a command with its environment, reads its recorded output, and pushes a file', async () => {
  await client.operations.wait(
    (await client.instances.create({ name: 'db-2', type: 'container', source: { type: 'image', alias: 'debian/12' }, start: true })).id,
  )
  expect((await client.instances.state('db-2')).network?.eth0?.addresses[0]).toMatchObject({ family: 'inet', address: expect.stringMatching(/^10\.0\.0\./) })

  const ran = await client.operations.wait((await client.instances.exec('db-2', { command: ['echo', 'hi'], environment: { GREETING: 'there' } })).id)
  expect(ran.metadata?.return).toBe(0)
  expect(await client.instances.output((ran.metadata?.output as Record<string, string>)['1']!)).toBe('echo hi there')
  const failed = await client.operations.wait((await client.instances.exec('db-2', { command: ['false'] })).id)
  expect(failed.metadata?.return).toBe(1)

  await client.instances.push('db-2', '/tmp/in.sql', 'select 1;')
  expect(fake.files.get('db-2:/tmp/in.sql')).toBe('select 1;')
})

test('copies an image to another Incus with a one-time secret', async () => {
  const otherSocket = join(tmpdir(), `cloudhatch-fake-incus-other-${process.pid}.sock`)
  const otherFake = startFakeIncus(otherSocket)
  const other = incus({ socket: otherSocket })
  await client.operations.wait((await client.instances.create({ name: 'gold-1', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  const fingerprint = String((await client.operations.wait((await client.images.publish('gold-1')).id)).metadata?.fingerprint)
  await expect(other.images.get(fingerprint)).rejects.toMatchObject({ code: 404 })

  const { environment } = await client.server()
  const secret = String((await client.images.secret(fingerprint)).metadata?.secret)
  await other.operations.wait(
    (await other.images.pull({ server: `https://${environment.addresses![0]}`, fingerprint, secret, certificate: environment.certificate })).id,
  )
  expect(await other.images.get(fingerprint)).toMatchObject({ fingerprint })
  await otherFake.stop()
})

test('a client for one cluster member sends target with every call', async () => {
  const paths: string[] = []
  const member = incus({
    project: 'prj-a',
    target: 'node-1',
    transport: async (_method, path) => {
      paths.push(path)
      return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: [] } }
    },
  })
  await member.instances.list()
  expect(paths).toEqual(['/1.0/instances?recursion=1&project=prj-a&target=node-1'])
})

test('a cluster join token carries what the new member needs, as Incus encodes it', async () => {
  const token = JSON.parse(Buffer.from(await client.cluster.joinToken('node-2'), 'base64').toString())
  expect(token).toMatchObject({ server_name: 'node-2', secret: 'fake-secret', fingerprint: 'fake-fingerprint', addresses: [expect.stringContaining(':8443')] })
})
