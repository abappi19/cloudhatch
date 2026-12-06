import { expect, test } from 'vitest'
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
    if (path === OVN_PATH || path === '/1.0') ovn.push({ nodeId, method, body })
    else if (method === 'PUT') sent[nodeId] = body as OverlayConfig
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
  expect(ovn.slice(0, 3)).toEqual([
    { nodeId: a!.id, method: 'PUT', body: { central: true, encapIp: '100.96.0.1', remote: '100.96.0.1' } },
    { nodeId: b!.id, method: 'PUT', body: { central: false, encapIp: '100.96.0.2', remote: '100.96.0.1' } },
    { nodeId: a!.id, method: 'PATCH', body: { config: { 'network.ovn.northbound_connection': 'tcp:100.96.0.1:6641' } } },
  ])
})
