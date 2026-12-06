import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import type { OverlayConfig } from '@cloudhatch/protocol/overlay'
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
  const call = async (nodeId: string, method: string, _path: string, body?: unknown) => {
    if (method === 'PUT') sent[nodeId] = body as OverlayConfig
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
})
