import { expect, test } from 'vitest'
import { type OverlayNode, peersFor } from '../peers.util'

const node = (n: number, endpoint: string | null, isPublic: boolean): OverlayNode => ({
  nodeId: `node-${n}`,
  publicKey: `key${n}`,
  endpoint,
  public: isPublic,
  address: `100.96.0.${n}`,
})
const hub = node(1, '203.0.113.1:51820', true)
const cloud = node(2, '203.0.113.2:51820', true)
const home = node(3, '192.168.1.10:51820', false)
const office = node(4, '10.0.0.5:51820', false)

test('public nodes peer with everyone and dial only the public ones', () => {
  expect(peersFor(hub, [hub, cloud, home, office])).toEqual([
    { publicKey: 'key2', allowedIps: ['100.96.0.2/32'], endpoint: '203.0.113.2:51820' },
    { publicKey: 'key3', allowedIps: ['100.96.0.3/32'] },
    { publicKey: 'key4', allowedIps: ['100.96.0.4/32'] },
  ])
})

test('a node behind NAT dials the public nodes and reaches the other hidden ones through the hub', () => {
  expect(peersFor(home, [hub, cloud, home, office])).toEqual([
    { publicKey: 'key1', allowedIps: ['100.96.0.1/32', '100.96.0.4/32'], endpoint: '203.0.113.1:51820', keepalive: 25 },
    { publicKey: 'key2', allowedIps: ['100.96.0.2/32'], endpoint: '203.0.113.2:51820', keepalive: 25 },
  ])
})

test('with no public node, every node dials every other on the LAN', () => {
  expect(peersFor(home, [home, office])).toEqual([{ publicKey: 'key4', allowedIps: ['100.96.0.4/32'], endpoint: '10.0.0.5:51820', keepalive: 25 }])
})
