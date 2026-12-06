import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '@cloudhatch/api'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incusEventListeners, incusOn } from '@cloudhatch/feature-nodes'
import { certificateExpires } from '@cloudhatch/protocol/node-key'
import { runAgent } from '../services/agent.service'
import { joinCluster } from '../services/join.service'
import { startListeners } from './listeners'

// The whole path on one machine: the API, a node joining with a token over the join listener (the CA
// checked against the token), its agent connecting to the agent listener with its certificate, and the
// control plane driving the node's Incus (the fake one) through the agent.
const socket = join(tmpdir(), `cloudhatch-agent-test-${process.pid}.sock`)
const fake = startFakeIncus(socket)
let url = ''
let stopListeners = () => {}
beforeAll(async () => {
  app.listen(0)
  url = `http://localhost:${app.server!.port}`
  stopListeners = await startListeners()
})
// Not awaited: under Vitest the promise Bun's stop returns never settles, and the hook would time out.
afterAll(async () => {
  app.server?.stop(true)
  stopListeners()
  await fake.stop()
})

const admin = { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' }
const status = async (nodeId: string) => (await (await fetch(`${url}/v1/nodes/${nodeId}`, { headers: admin })).json()).status
const until = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 200 && !(await check()); i++) await Bun.sleep(10)
}

test('a node joins, its agent connects, and the control plane runs Incus calls through it', async () => {
  const { token } = await (await fetch(`${url}/v1/nodes/join-tokens`, { method: 'POST', headers: admin, body: '{}' })).json()
  const config = await joinCluster(token, 'node-e2e')
  expect(config).toMatchObject({
    url: 'wss://localhost:19444',
    nodeId: expect.stringMatching(/^node-/),
    certificate: expect.stringContaining('BEGIN CERTIFICATE'),
  })

  const agent = runAgent(config, { socket })
  await until(async () => (await status(config.nodeId)) === 'ready')
  expect(await status(config.nodeId)).toBe('ready')

  const remote = incusOn(config.nodeId)
  await remote.operations.wait((await remote.instances.create({ name: 'web-1', type: 'container', source: { type: 'image', alias: 'debian/12' } })).id)
  expect(fake.instances.get('web-1')).toMatchObject({ status: 'Stopped' })
  expect((await remote.instances.list()).map((i) => i.name)).toEqual(['web-1'])
  await expect(remote.instances.get('nope')).rejects.toThrow('Instance not found')
  // Large bodies stream both ways through the agent, in chunks: a 6 MB file up, and back down.
  const big = 'cloudhatch '.repeat(600_000)
  await remote.instances.push('web-1', '/var/backups/dump.sql', new Blob([big]).stream())
  expect(fake.files.get('web-1:/var/backups/dump.sql')).toBe(big)
  const back = await remote.download('/1.0/instances/web-1/files?path=/var/backups/dump.sql')
  expect(await new Response(back).text()).toBe(big)
  await expect(remote.download('/1.0/instances/web-1/files?path=/nope')).rejects.toThrow('Not found')

  // Raw answers and bodies pass through the agent as text: a console log out, a file in.
  expect(await remote.instances.consoleLog('web-1')).toBe('web-1 login: ')
  await remote.instances.push('web-1', '/etc/motd', 'hello\n')
  expect(fake.files.get('web-1:/etc/motd')).toBe('hello\n')

  // Incus's lifecycle events on the node reach the control plane's listeners.
  const heard: [string, unknown][] = []
  incusEventListeners.push(async (nodeId, event) => {
    heard.push([nodeId, event])
  })
  await until(async () => fake.eventListeners() > 0)
  const started = { type: 'lifecycle', metadata: { action: 'instance-started', source: '/1.0/instances/web-1' } }
  fake.emit(started)
  await until(async () => heard.length > 0)
  expect(heard).toEqual([[config.nodeId, started]])

  agent.stop()
  await until(async () => (await status(config.nodeId)) === 'offline')
  expect(await status(config.nodeId)).toBe('offline')
})

test('a used token is refused with the reason', async () => {
  const { token } = await (await fetch(`${url}/v1/nodes/join-tokens`, { method: 'POST', headers: admin, body: '{}' })).json()
  await joinCluster(token, 'node-once')
  await expect(joinCluster(token, 'node-twice')).rejects.toThrow('The join token is wrong, used or expired.')
})

test('an agent whose certificate runs out within 10 days gets a new one, and hands it over to be kept', async () => {
  const { token } = await (await fetch(`${url}/v1/nodes/join-tokens`, { method: 'POST', headers: admin, body: '{}' })).json()
  const config = await joinCluster(token, 'node-renew')
  // 25 of the certificate's 30 days later, by the clock both sides read.
  vi.setSystemTime(Date.now() + 25 * 24 * 3600_000)
  let renewed: typeof config | undefined
  const agent = runAgent(config, { socket, onRenewed: (next) => (renewed = next) })
  await until(async () => renewed !== undefined)
  vi.useRealTimers()
  agent.stop()
  expect(renewed!.key).not.toBe(config.key)
  expect(certificateExpires(renewed!.certificate).getTime()).toBeGreaterThan(certificateExpires(config.certificate).getTime())
})
