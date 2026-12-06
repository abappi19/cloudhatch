import { afterAll, beforeAll, expect, test } from 'vitest'
import { Elysia } from 'elysia'
import { agentListenerTls } from '@cloudhatch/feature-pki'
import { connectAgent } from '@cloudhatch/protocol/connect'
import { newNodeKey } from '@cloudhatch/protocol/node-key'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { agentListener, callAgent, incusFor, incusJoinFor, incusOn, joinIncusCluster } from '../index'
import { ADMIN, call, joinAs } from './helpers'

// The agent listener as serve runs it: TLS with the internal CA, client certificates required.
let url = ''
const listener = new Elysia().use(agentListener)
beforeAll(async () => {
  listener.listen({ port: 0, tls: await agentListenerTls() })
  url = `wss://localhost:${listener.server!.port}`
})
// Not awaited: under Vitest the promise Bun's stop returns never settles, and the hook would time out.
afterAll(() => {
  listener.server?.stop(true)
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

type Joined = Awaited<ReturnType<typeof joinAs>>

/** A hand-made agent: connects with the node's certificate and secret, and keeps the frames it gets. */
function agent({ nodeId, secret, ca, certificate, key }: Joined) {
  const ws = connectAgent(url, nodeId, secret, { ca, cert: certificate, key })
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

test('a wrong secret, or no client certificate, is refused before the websocket opens', async () => {
  const joined = await joinAs('agent-wrong')
  expect((await agent({ ...joined, secret: 'not-the-secret' }).closed).code).not.toBe(1000)
  const bare = new (WebSocket as unknown as new (u: string, o: object) => WebSocket)(`${url}/v1/agent/connect`, {
    headers: { authorization: `Bearer ${joined.nodeId}.${joined.secret}` },
    tls: { ca: joined.ca },
  })
  let opened = false
  bare.onopen = () => {
    opened = true
  }
  await new Promise((resolve) => {
    bare.onclose = resolve
    bare.onerror = resolve
  })
  expect(opened).toBe(false)
})

test('an agent on an unsupported protocol is told to upgrade', async () => {
  const a = agent(await joinAs('agent-old'))
  await a.opened
  a.send({ ...hello, protocol: PROTOCOL + 1 })
  expect((await a.closed).code).toBe(4001)
})

test('hello makes the node ready, calls go through the agent, and closing makes it offline', async () => {
  const joined = await joinAs('agent-ok')
  const { nodeId } = joined
  const a = agent(joined)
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
  // The first calls in a project ask whether its Incus project exists (here it does), then go on.
  await until(() => a.frames.length > 3)
  for (const ask of a.frames.slice(2) as { id: string; path: string }[]) {
    expect(ask.path).toBe('/1.0/projects/prj-x')
    a.send({ type: 'result', id: ask.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: { name: 'prj-x' } } })
  }
  await until(() => a.frames.length > 5)
  const [cluster, own] = a.frames.slice(4) as { id: string; path: string }[]
  expect(cluster!.path).toBe('/1.0/networks?recursion=1&project=prj-x')
  expect(own!.path).toBe(`/1.0/instances?recursion=1&project=prj-x&target=${nodeId}`)
  for (const frame of [cluster!, own!])
    a.send({ type: 'result', id: frame.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: [] } })
  expect([await network, await member]).toEqual([[], []])

  // A node joining now gets a token for the Incus cluster, asked for through this agent.
  const asked = incusJoinFor('node-next')
  await until(() => a.frames.length > 6)
  const tokenCall = a.frames[6] as { id: string; method: string; path: string; body: unknown }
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
  await until(() => a.frames.length > 7)
  const init = a.frames[7] as { id: string; method: string; path: string; body: unknown }
  expect(init).toMatchObject({ method: 'POST', path: '/cloudhatch/incus-init', body: { name: nodeId, address: '100.96.0.1', bootstrap: true } })
  a.send({ type: 'result', id: init.id, status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } })
  await setUp

  // A new certificate for a new key, before the old one runs out.
  const { csr } = await newNodeKey(nodeId)
  a.send({ type: 'renew', csr })
  await until(() => a.frames.length > 8)
  expect(a.frames[8]).toMatchObject({ type: 'certificate', certificate: expect.stringContaining('BEGIN CERTIFICATE'), ca: joined.ca })

  a.ws.close()
  await a.closed
  await until(async () => (await status(nodeId)) === 'offline')
  expect(await status(nodeId)).toBe('offline')
  await expect(callAgent(nodeId, 'GET', '/1.0')).rejects.toThrow('is not connected')
})

test("a project's first Incus call makes its Incus project when it is missing, sharing the default project's profiles and images", async () => {
  const joined = await joinAs('agent-project')
  const a = agent(joined)
  await a.opened
  a.send(hello)
  await until(() => a.frames.length > 0)
  const listed = incusFor('prj-new', joined.nodeId).instances.list()
  const answer = async (index: number, status: number, body: unknown) => {
    await until(() => a.frames.length > index)
    const frame = a.frames[index] as { id: string; method: string; path: string; body?: unknown }
    a.send({ type: 'result', id: frame.id, status, body })
    return frame
  }
  expect(await answer(1, 404, { type: 'error', error: 'Project not found', error_code: 404 })).toMatchObject({ method: 'GET', path: '/1.0/projects/prj-new' })
  expect(await answer(2, 200, { type: 'sync', status: 'Success', status_code: 200, metadata: null })).toMatchObject({
    method: 'POST',
    path: '/1.0/projects',
    body: { name: 'prj-new', config: { 'features.profiles': 'false', 'features.images': 'false' } },
  })
  expect(await answer(3, 200, { type: 'sync', status: 'Success', status_code: 200, metadata: [] })).toMatchObject({
    path: expect.stringContaining('/1.0/instances?'),
  })
  expect(await listed).toEqual([])
  a.ws.close()
  await a.closed
})

test('a removed node is disconnected, refused, and gets no new certificate', async () => {
  const { removalChecks } = await import('../index')
  const joined = await joinAs('agent-removed')
  const a = agent(joined)
  await a.opened
  a.send(hello)
  await until(() => a.frames.length > 0)

  removalChecks.push(async (id) => (id === joined.nodeId ? '1 instance runs on it' : undefined))
  const refused = await call('DELETE', `/v1/nodes/${joined.nodeId}`, { headers: ADMIN })
  expect(refused.status).toBe(409)
  expect((await refused.json()).message).toBe("The node can't be removed yet: 1 instance runs on it.")
  removalChecks.pop()

  expect((await call('DELETE', `/v1/nodes/${joined.nodeId}`)).status).toBe(401)
  expect((await call('DELETE', `/v1/nodes/${joined.nodeId}`, { headers: ADMIN })).status).toBe(204)
  expect((await a.closed).code).toBe(4004)
  expect(await status(joined.nodeId)).toBe('removed')
  // Its secret no longer signs it in.
  expect((await agent(joined).closed).code).not.toBe(1000)
  expect((await call('DELETE', '/v1/nodes/node-missing', { headers: ADMIN })).status).toBe(404)
})
