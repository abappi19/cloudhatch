import { expect, test } from 'vitest'
import { joinToken } from '@cloudhatch/protocol'
import { ADMIN, call, joinAs } from './helpers'

test('only a cluster admin makes join tokens, and gets the install command with it', async () => {
  expect((await call('POST', '/v1/nodes/join-tokens', { body: {} })).status).toBe(401)
  const res = await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: { roles: ['compute', 'storage'] } })
  expect(res.status).toBe(200)
  const made = await res.json()
  expect(joinToken.decode(made.token).url).toBe('http://localhost')
  expect(made.roles).toEqual(['compute', 'storage'])
  expect(made.command).toBe(`curl -fsSL https://raw.githubusercontent.com/abappi19/cloudhatch/main/packaging/install.sh | sh -s -- --join ${made.token}`)
})

test('a join token works once, and the new node is listed without its secret', async () => {
  const { token } = await (await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: {} })).json()
  const secret = joinToken.decode(token).secret
  const joined = await call('POST', '/v1/nodes/join', { body: { secret, name: 'node-a' } })
  expect(joined.status).toBe(200)
  const { nodeId } = await joined.json()

  const again = await call('POST', '/v1/nodes/join', { body: { secret, name: 'node-b' } })
  expect(again.status).toBe(401)
  expect((await call('POST', '/v1/nodes/join', { body: { secret: 'made-up', name: 'node-c' } })).status).toBe(401)

  const node = await (await call('GET', `/v1/nodes/${nodeId}`, { headers: ADMIN })).json()
  expect(node).toMatchObject({ id: nodeId, name: 'node-a', roles: ['compute'], status: 'joining' })
  expect(node).not.toHaveProperty('secretHash')
  expect((await (await call('GET', '/v1/nodes', { headers: ADMIN })).json()).map((n: { name: string }) => n.name)).toContain('node-a')
})

test('a second node with the same name is refused', async () => {
  await joinAs('node-dup')
  const { token } = await (await call('POST', '/v1/nodes/join-tokens', { headers: ADMIN, body: {} })).json()
  const res = await call('POST', '/v1/nodes/join', { body: { secret: joinToken.decode(token).secret, name: 'node-dup' } })
  expect(res.status).toBe(409)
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
