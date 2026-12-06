import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '@cloudhatch/api'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { callAgent } from '@cloudhatch/feature-nodes'
import { HAPROXY_PATH } from '@cloudhatch/protocol/haproxy'
import { runAgent } from '../services/agent.service'
import { joinCluster } from '../services/join.service'
import { startListeners } from './listeners'

// A call the agent answers itself that throws, as writing HAProxy's files without root does.
vi.mock('../services/haproxy.service', () => ({
  applyHaproxy: () => {
    throw new Error("EACCES: permission denied, open '/etc/haproxy/haproxy.cfg'")
  },
}))

const socket = join(tmpdir(), `cloudhatch-agent-errors-${process.pid}.sock`)
const fake = startFakeIncus(socket)
let stopListeners = () => {}
beforeAll(async () => {
  stopListeners = await startListeners()
})
afterAll(async () => {
  stopListeners()
  await fake.stop()
})

test('a call that throws on the node is answered with the error, and the agent carries on', async () => {
  const headers = { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' }
  const { token } = await (await app.handle(new Request('http://localhost/v1/nodes/join-tokens', { method: 'POST', headers, body: '{}' }))).json()
  const config = await joinCluster(token, 'node-errors')
  const agent = runAgent(config, { socket })
  for (let i = 0; i < 200; i++) {
    if (
      await callAgent(config.nodeId, 'GET', '/1.0').then(
        () => true,
        () => false,
      )
    )
      break
    await Bun.sleep(10)
  }

  const failed = await callAgent(config.nodeId, 'PUT', HAPROXY_PATH, { config: 'global' })
  expect(failed).toMatchObject({ status: 500, body: { type: 'error', error: expect.stringContaining('EACCES') } })
  expect((await callAgent(config.nodeId, 'GET', '/1.0')).status).toBe(200)
  agent.stop()
})
