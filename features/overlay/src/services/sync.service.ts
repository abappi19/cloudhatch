import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { callAgent } from '@cloudhatch/feature-nodes'
import { OVERLAY_PATH, type OverlayInfo } from '@cloudhatch/protocol/overlay'
import { OVERLAY_PREFIX } from '../consts/overlay.const'
import { overlayPeers } from '../db/overlay.schema'
import { pickEndpoint } from '../utils/endpoint.util'
import { peersFor } from '../utils/peers.util'
import { syncOvn } from './ovn-sync.service'

type Call = typeof callAgent

/** The next free overlay address: `100.96.0.1`, `100.96.0.2` … `100.96.255.254`. */
const nextAddress = (taken: string[]) => {
  const used = new Set(taken)
  for (let i = 1; i < 65535; i++) {
    const address = `${OVERLAY_PREFIX}.${i >> 8}.${i & 255}`
    if ((i & 255) !== 0 && (i & 255) !== 255 && !used.has(address)) return address
  }
  throw new Error('The overlay has no address left.')
}

/**
 * Reads every ready node's WireGuard key and addresses through its agent, gives new nodes an overlay
 * address, then sends each node its peers, and sets up OVN once there are two nodes. A node that doesn't answer is skipped until the next run.
 * ponytail: pushes every node's config each run (WireGuard applies it without a blip); send only changes
 * when the node count makes it matter.
 */
export async function syncOverlay(call: Call = callAgent) {
  const ready = await db.select().from(nodes).where(eq(nodes.status, 'ready'))
  for (const node of ready) {
    const answer = await call(node.id, 'GET', OVERLAY_PATH).catch(() => undefined)
    if (answer?.status !== 200) continue
    const info = answer.body as OverlayInfo
    const [known] = await db.select().from(overlayPeers).where(eq(overlayPeers.nodeId, node.id))
    const address = known?.address ?? nextAddress((await db.select({ address: overlayPeers.address }).from(overlayPeers)).map((p) => p.address))
    const row = { nodeId: node.id, publicKey: info.publicKey, ...pickEndpoint(info.addresses), address, updatedAt: new Date() }
    await db.insert(overlayPeers).values(row).onConflictDoUpdate({ target: overlayPeers.nodeId, set: row })
  }
  const readyIds = new Set(ready.map((n) => n.id))
  const members = (await db.select().from(overlayPeers)).filter((p) => readyIds.has(p.nodeId))
  for (const self of members) {
    await call(self.nodeId, 'PUT', OVERLAY_PATH, { address: `${self.address}/16`, peers: peersFor(self, members) }).catch((error: Error) =>
      console.error(`Sending node ${self.nodeId} its overlay peers failed: ${error.message}`),
    )
  }
  await syncOvn(members, call)
}

/** A node's overlay address, for Incus's and OVN's addresses between nodes once the overlay is up. */
export const overlayAddress = async (nodeId: string) => (await db.select().from(overlayPeers).where(eq(overlayPeers.nodeId, nodeId)))[0]?.address

/** A node's own first IPv4 address, as its agent reports it, or undefined when the agent doesn't answer. */
export async function ownAddress(nodeId: string, call: Call = callAgent) {
  const answer = await call(nodeId, 'GET', OVERLAY_PATH).catch(() => undefined)
  return answer?.status === 200 ? (answer.body as OverlayInfo).addresses[0] : undefined
}
