import type { OverlayPeer } from '@cloudhatch/protocol/overlay'

/** A node in the overlay as the control plane knows it. `endpoint` is `ip:port`; `public` when others can dial it. */
export type OverlayNode = { nodeId: string; publicKey: string; endpoint: string | null; public: boolean; address: string }

/** Behind NAT a node keeps its mapping open with a packet this often (seconds). */
const KEEPALIVE = 25

/**
 * Each node's WireGuard peers. A public node peers with every node and dials the public ones. A node behind
 * NAT dials the public nodes directly and reaches the other NAT'd nodes through the hub, the first public
 * node, which forwards between them. With no public node at all (one LAN), every node dials every other.
 * ponytail: two NAT'd nodes on the same LAN still go through the hub; try them directly first if the hub's
 * traffic matters.
 */
export function peersFor(self: OverlayNode, nodes: OverlayNode[]): OverlayPeer[] {
  const others = nodes.filter((n) => n.nodeId !== self.nodeId)
  const hub = nodes.find((n) => n.public && n.endpoint)
  const peer = (n: OverlayNode, allowedIps = [`${n.address}/32`]): OverlayPeer => ({
    publicKey: n.publicKey,
    allowedIps,
    ...(n.endpoint && (n.public || !hub) ? { endpoint: n.endpoint } : {}),
    ...(self.public ? {} : { keepalive: KEEPALIVE }),
  })
  if (self.public || !hub) return others.map((n) => peer(n))
  const hidden = others.filter((n) => !n.public)
  return others.filter((n) => n.public).map((n) => peer(n, n === hub ? [`${n.address}/32`, ...hidden.map((h) => `${h.address}/32`)] : undefined))
}
