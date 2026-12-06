import { expect, test } from 'vitest'
import { inArray } from 'drizzle-orm'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import type { OverlayConfig } from '@cloudhatch/protocol/overlay'
import { OVN_PATH } from '@cloudhatch/protocol/ovn'
import { overlayAddress, syncOverlay } from '../index'

const key = (n: number) => `${String(n).repeat(43)}=`

test('gives each ready node an address and sends every one its peers', async () => {
  const [a, b, c] = await db
    .insert(nodes)
    .values([
      { name: 'cloud', roles: ['control'], status: 'ready' },
      { name: 'home', roles: ['compute'], status: 'ready' },
      { name: 'off', roles: ['compute'], status: 'offline' },
    ])
    .returning()
  const addresses: Record<string, string[]> = { [a!.id]: ['203.0.113.1'], [b!.id]: ['192.168.1.9'] }
  const sent: Record<string, OverlayConfig> = {}
  const ovn: unknown[] = []
  const call = async (nodeId: string, method: string, path: string, body?: unknown) => {
    if (path === OVN_PATH || path.startsWith('/1.0')) {
      ovn.push({ nodeId, method, path, body })
      return { status: path === '/1.0/networks/UPLINK' ? 404 : 200, body: null }
    } else if (method === 'PUT') sent[nodeId] = body as OverlayConfig
    return { status: 200, body: { publicKey: key(nodeId === a!.id ? 1 : 2), addresses: addresses[nodeId] } }
  }

  await syncOverlay(call)
  await syncOverlay(call) // keeps the addresses it gave
  expect(await overlayAddress(a!.id)).toBe('100.96.0.1')
  expect(await overlayAddress(b!.id)).toBe('100.96.0.2')
  expect(await overlayAddress(c!.id)).toBeUndefined()
  expect(sent[a!.id]).toEqual({ address: '100.96.0.1/16', peers: [{ publicKey: key(2), allowedIps: ['100.96.0.2/32'] }] })
  expect(sent[b!.id]).toEqual({
    address: '100.96.0.2/16',
    peers: [{ publicKey: key(1), allowedIps: ['100.96.0.1/32'], endpoint: '203.0.113.1:51820', keepalive: 25 }],
  })
  // Two nodes: OVN, with the control plane's node as the central one, over the overlay.
  expect(ovn.slice(0, 7)).toEqual([
    { nodeId: a!.id, method: 'PUT', path: OVN_PATH, body: { central: true, encapIp: '100.96.0.1', remote: '100.96.0.1' } },
    { nodeId: b!.id, method: 'PUT', path: OVN_PATH, body: { central: false, encapIp: '100.96.0.2', remote: '100.96.0.1' } },
    { nodeId: a!.id, method: 'PATCH', path: '/1.0', body: { config: { 'network.ovn.northbound_connection': 'tcp:100.96.0.1:6641' } } },
    // The UPLINK bridge: pending on each member, then made across the cluster.
    { nodeId: a!.id, method: 'GET', path: '/1.0/networks/UPLINK', body: undefined },
    { nodeId: a!.id, method: 'POST', path: `/1.0/networks?target=${a!.id}`, body: { name: 'UPLINK', type: 'bridge', config: {} } },
    { nodeId: b!.id, method: 'POST', path: `/1.0/networks?target=${b!.id}`, body: { name: 'UPLINK', type: 'bridge', config: {} } },
    {
      nodeId: a!.id,
      method: 'POST',
      path: '/1.0/networks',
      body: { name: 'UPLINK', type: 'bridge', config: expect.objectContaining({ 'ipv4.ovn.ranges': '10.254.254.128-10.254.254.254' }) },
    },
  ])
})

test('with a public range, UPLINK carries it as ipv4.routes, set on one made before', async () => {
  const [a, b] = await db
    .insert(nodes)
    .values([
      { name: 'r1', roles: ['control'], status: 'ready' },
      { name: 'r2', roles: ['compute'], status: 'ready' },
    ])
    .returning()
  const calls: { method: string; path: string; body?: unknown }[] = []
  const call = async (nodeId: string, method: string, path: string, body?: unknown) => {
    calls.push({ method, path, body })
    if (path === OVN_PATH || path.startsWith('/1.0')) return { status: 200, body: null }
    return { status: 200, body: { publicKey: key(nodeId === a!.id ? 3 : 4), addresses: ['192.168.9.9'] } }
  }
  env.CLOUDHATCH_OVN_PUBLIC_RANGE = '203.0.113.0/28'
  try {
    await syncOverlay(call)
  } finally {
    env.CLOUDHATCH_OVN_PUBLIC_RANGE = undefined
  }
  expect(calls).toContainEqual({ method: 'PATCH', path: '/1.0/networks/UPLINK', body: { config: { 'ipv4.routes': '203.0.113.0/28' } } })
  await db.delete(nodes).where(inArray(nodes.id, [a!.id, b!.id]))
})
