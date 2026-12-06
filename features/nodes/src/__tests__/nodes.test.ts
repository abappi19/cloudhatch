import { expect, test } from 'vitest'
import { caCertificate } from '@cloudhatch/feature-pki'
import { newNodeKey } from '@cloudhatch/protocol/node-key'
import { caFingerprint, joinToken } from '@cloudhatch/protocol'
import { ADMIN, call, joinAs, joinCall } from './helpers'

const newToken = async () => (await (await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: {} })).json()).token as string

test('only a cluster admin makes join tokens: the join listener, the CA pinned, and the install command', async () => {
  expect((await call('POST', '/v1/nodes/join-tokens', { body: {} })).status).toBe(401)
  const res = await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: { roles: ['compute', 'storage'] } })
  expect(res.status).toBe(200)
  const made = await res.json()
  expect(joinToken.decode(made.token)).toMatchObject({ url: 'https://localhost:9445', fingerprint: caFingerprint(await caCertificate()) })
  expect(made.roles).toEqual(['compute', 'storage'])
  expect(made.command).toBe(`curl -fsSL https://raw.githubusercontent.com/abappi19/cloudhatch/main/packaging/install.sh | sh -s -- --join ${made.token}`)
})

test('the join listener gives the CA, which matches the fingerprint in tokens', async () => {
  expect(caFingerprint(await (await joinCall('/v1/pki/ca')).text())).toBe(joinToken.decode(await newToken()).fingerprint)
})

test('a join token works once, gives the node a certificate, and the node is listed without its secret', async () => {
  const secret = joinToken.decode(await newToken()).secret
  const { csr } = await newNodeKey('node-a')
  const joined = await joinCall('/v1/nodes/join', { secret, name: 'node-a', csr })
  expect(joined.status).toBe(200)
  const answer = await joined.json()
  expect(answer).toMatchObject({ certificate: expect.stringContaining('BEGIN CERTIFICATE'), ca: await caCertificate(), agentUrl: 'wss://localhost:9444' })

  expect((await joinCall('/v1/nodes/join', { secret, name: 'node-b', csr })).status).toBe(401)
  expect((await joinCall('/v1/nodes/join', { secret: 'made-up', name: 'node-c', csr })).status).toBe(401)
  // Joining isn't on the main API any more.
  expect((await call('POST', '/v1/nodes/join', { body: { secret, name: 'node-d', csr } })).status).not.toBe(200)

  const node = await (await call('GET', `/v1/nodes/${answer.nodeId}`, { headers: ADMIN })).json()
  expect(node).toMatchObject({ id: answer.nodeId, name: 'node-a', roles: ['compute'], status: 'joining' })
  expect(node).not.toHaveProperty('secretHash')
  expect((await (await call('GET', '/v1/nodes', { headers: ADMIN })).json()).map((n: { name: string }) => n.name)).toContain('node-a')
})

test('a request that is not a signed certificate request gives the token back', async () => {
  const secret = joinToken.decode(await newToken()).secret
  expect((await joinCall('/v1/nodes/join', { secret, name: 'node-bad-csr', csr: 'not a request' })).status).not.toBe(200)
  const { csr } = await newNodeKey('node-bad-csr')
  expect((await joinCall('/v1/nodes/join', { secret, name: 'node-bad-csr', csr })).status).toBe(200)
})

test('a second node with the same name is refused', async () => {
  await joinAs('node-dup')
  const { csr } = await newNodeKey('node-dup')
  expect((await joinCall('/v1/nodes/join', { secret: joinToken.decode(await newToken()).secret, name: 'node-dup', csr })).status).toBe(409)
})

test('draining a node', async () => {
  const { nodeId } = await joinAs('node-drain')
  expect((await call('POST', `/v1/nodes/${nodeId}/drain`)).status).toBe(401)
  expect(await (await call('POST', `/v1/nodes/${nodeId}/drain`, { headers: ADMIN })).json()).toMatchObject({ status: 'draining' })
  expect((await call('POST', '/v1/nodes/node-missing/drain', { headers: ADMIN })).status).toBe(404)
})

test("the control plane's own machine registers as a node, with a new secret each start", async () => {
  const { registerLocalNode } = await import('../index')
  const first = await registerLocalNode('local-node', ['control', 'compute'])
  const again = await registerLocalNode('local-node', ['control', 'compute'])
  expect(again.nodeId).toBe(first.nodeId)
  expect(again.secret).not.toBe(first.secret)
  expect(await (await call('GET', `/v1/nodes/${first.nodeId}`, { headers: ADMIN })).json()).toMatchObject({ name: 'local-node', roles: ['control', 'compute'] })
})

test('the first node starts the Incus cluster; with members but none online, joining waits', async () => {
  const { incusJoinFor } = await import('../index')
  const { db } = await import('@cloudhatch/db')
  const { nodes } = await import('@cloudhatch/db/schema/nodes.schema')
  const { eq } = await import('drizzle-orm')
  await db.delete(nodes)
  expect(await incusJoinFor('node-first')).toEqual({ bootstrap: true })
  const { nodeId } = await joinAs('node-member')
  await db.update(nodes).set({ incus: 'ready' }).where(eq(nodes.id, nodeId))
  await expect(incusJoinFor('node-later')).rejects.toThrow('No Incus cluster member is online')
})
