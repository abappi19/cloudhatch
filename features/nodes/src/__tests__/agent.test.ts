import { afterAll, beforeAll, expect, test } from 'vitest'
import { connectAgent } from '@cloudhatch/protocol/connect'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { callAgent, incusOn } from '../index'
import { ADMIN, app, call, joinAs } from './helpers'

let url = ''
beforeAll(() => {
  app.listen(0)
  url = `http://localhost:${app.server!.port}`
})
// Not awaited: under Vitest the promise Bun's stop returns never settles, and the hook would time out.
afterAll(() => {
  app.server?.stop(true)
})

const hello = { type: 'hello', protocol: PROTOCOL, agentVersion: '0.1.0', arch: 'amd64', cpus: 4, memoryMb: 8192, kvm: true }

/** A hand-made agent: connects with the node's secret and keeps the frames it gets. */
function agent(nodeId: string, secret: string) {
  const ws = connectAgent(url, nodeId, secret)
  const frames: Record<string, unknown>[] = []
  const closed = new Promise<CloseEvent>((resolve) => ws.addEventListener('close', resolve))
  ws.addEventListener('message', (e) => frames.push(JSON.parse(String(e.data))))
  const opened = new Promise((resolve) => ws.addEventListener('open', resolve))
  return { ws, frames, closed, opened, send: (frame: unknown) => ws.send(JSON.stringify(frame)) }
}
const until = async (check: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 100 && !(await check()); i++) await Bun.sleep(10)
}
const status = async (nodeId: string) => (await (await call('GET', `/v1/nodes/${nodeId}`, { headers: ADMIN })).json()).status

test('a wrong secret is refused before the websocket opens', async () => {
  const { nodeId } = await joinAs('agent-wrong')
  const closed = await agent(nodeId, 'not-the-secret').closed
  expect(closed.code).not.toBe(1000)
})

test('an agent on an unsupported protocol is told to upgrade', async () => {
  const { nodeId, secret } = await joinAs('agent-old')
  const a = agent(nodeId, secret)
  await a.opened
  a.send({ ...hello, protocol: PROTOCOL + 1 })
  expect((await a.closed).code).toBe(4001)
})

test('hello makes the node ready, calls go through the agent, and closing makes it offline', async () => {
  const { nodeId, secret } = await joinAs('agent-ok')
  const a = agent(nodeId, secret)
  await a.opened
  a.send(hello)
  await until(() => a.frames.length > 0)
  expect(a.frames[0]).toEqual({ type: 'welcome', protocol: PROTOCOL })
  expect(await (await call('GET', `/v1/nodes/${nodeId}`, { headers: ADMIN })).json()).toMatchObject({
    status: 'ready',
    arch: 'amd64',
    cpus: 4,
    kvm: true,
    protocol: PROTOCOL,
  })

  // The Incus client on the control plane sends a call; this agent answers it as Incus would.
  const server = incusOn(nodeId).server()
  await until(() => a.frames.length > 1)
  const sent = a.frames[1] as { id: string; method: string; path: string }
  expect(sent).toMatchObject({ type: 'call', method: 'GET', path: '/1.0?project=default' })
  a.send({ type: 'result', id: sent.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: { api_version: '1.0' } } })
  expect(await server).toEqual({ api_version: '1.0' })

  a.ws.close()
  await a.closed
  await until(async () => (await status(nodeId)) === 'offline')
  expect(await status(nodeId)).toBe('offline')
  await expect(callAgent(nodeId, 'GET', '/1.0')).rejects.toThrow('is not connected')
})
