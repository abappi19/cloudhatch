import { afterAll, beforeAll, expect, test } from 'vitest'
import { connectAgent } from '@cloudhatch/protocol/connect'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { callAgent, incusFor, incusJoinFor, incusOn, joinIncusCluster } from '../index'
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

const hello = {
  type: 'hello',
  protocol: PROTOCOL,
  agentVersion: '0.1.0',
  arch: 'x86_64',
  cpus: 4,
  memoryMb: 8192,
  kvm: true,
  diskGb: 500,
  diskFreeGb: 320,
  incus: 'ready',
}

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
    arch: 'x86_64',
    cpus: 4,
    kvm: true,
    protocol: PROTOCOL,
    diskGb: 500,
    diskFreeGb: 320,
  })

  // The Incus client on the control plane sends a call; this agent answers it as Incus would.
  const server = incusOn(nodeId).server()
  await until(() => a.frames.length > 1)
  const sent = a.frames[1] as { id: string; method: string; path: string }
  expect(sent).toMatchObject({ type: 'call', method: 'GET', path: `/1.0?project=default&target=${nodeId}` })
  a.send({ type: 'result', id: sent.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: { api_version: '1.0' } } })
  expect(await server).toEqual({ api_version: '1.0' })

  // Cluster-wide calls go through any connected node; a node's own calls carry its name as the target.
  const network = incusFor('prj-x').networks.list()
  const member = incusFor('prj-x', nodeId).instances.list()
  await until(() => a.frames.length > 3)
  const [cluster, own] = a.frames.slice(2) as { id: string; path: string }[]
  expect(cluster!.path).toBe('/1.0/networks?recursion=1&project=prj-x')
  expect(own!.path).toBe(`/1.0/instances?recursion=1&project=prj-x&target=${nodeId}`)
  for (const frame of [cluster!, own!])
    a.send({ type: 'result', id: frame.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: [] } })
  expect([await network, await member]).toEqual([[], []])

  // A node joining now gets a token for the Incus cluster, asked for through this agent.
  const asked = incusJoinFor('node-next')
  await until(() => a.frames.length > 4)
  const tokenCall = a.frames[4] as { id: string; method: string; path: string; body: unknown }
  expect(tokenCall).toMatchObject({ method: 'POST', path: '/1.0/cluster/members?project=default', body: { server_name: 'node-next' } })
  const joinDetails = { serverName: 'node-next', secret: 's', fingerprint: 'f', addresses: ['10.0.0.2:8443'], expiresAt: 'later' }
  a.send({
    type: 'result',
    id: tokenCall.id,
    status: 202,
    body: { type: 'async', status: 'Operation created', status_code: 100, operation: '/1.0/operations/1', metadata: { id: '1', metadata: joinDetails } },
  })
  const { token } = (await asked) as { token: string }
  expect(JSON.parse(Buffer.from(token, 'base64').toString())).toMatchObject({ server_name: 'node-next', addresses: ['10.0.0.2:8443'] })

  // Setting a node's Incus up: the first member starts the cluster, on the overlay address it is given.
  const setUp = joinIncusCluster(nodeId, '100.96.0.1')
  await until(() => a.frames.length > 5)
  const init = a.frames[5] as { id: string; method: string; path: string; body: unknown }
  expect(init).toMatchObject({ method: 'POST', path: '/cloudhatch/incus-init', body: { name: nodeId, address: '100.96.0.1', bootstrap: true } })
  a.send({ type: 'result', id: init.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } })
  await setUp

  a.ws.close()
  await a.closed
  await until(async () => (await status(nodeId)) === 'offline')
  expect(await status(nodeId)).toBe('offline')
  await expect(callAgent(nodeId, 'GET', '/1.0')).rejects.toThrow('is not connected')
})
