import { and, count, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { heartbeatListeners, joinIncusCluster } from '@cloudhatch/feature-nodes'
import { overlayAddress, ownAddress } from '@cloudhatch/feature-overlay'

type Deps = {
  address?: (nodeId: string) => Promise<string | undefined>
  own?: (nodeId: string) => Promise<string | undefined>
  join?: (nodeId: string, address: string) => Promise<void>
  log?: (line: string) => void
}

// The nodes already told they wait for the overlay, so the log says it once.
const waiting = new Set<string>()

/**
 * On a node's heartbeat: once its Incus is installed, make it a member of the cluster (plan, Decisions): on
 * its overlay address, or, while it is the cluster's only node, on its own address without waiting for the
 * overlay, which only a second node needs. A failed try is logged and the next heartbeat tries again.
 */
export async function ensureIncusMember(nodeId: string, { address = overlayAddress, own = ownAddress, join = joinIncusCluster, log = console.log }: Deps = {}) {
  const [node] = await db.select({ incus: nodes.incus }).from(nodes).where(eq(nodes.id, nodeId))
  if (node?.incus !== 'installed') return
  const overlay = await address(nodeId)
  if (overlay) return join(nodeId, overlay)
  const [others] = await db
    .select({ n: count() })
    .from(nodes)
    .where(and(ne(nodes.id, nodeId), ne(nodes.status, 'removed')))
  const alone = !others?.n && (await own(nodeId))
  if (alone) return join(nodeId, alone)
  if (!waiting.has(nodeId)) log(`Node ${nodeId}: waiting for its WireGuard overlay address before setting up its Incus.`)
  waiting.add(nodeId)
}

heartbeatListeners.push((nodeId) => ensureIncusMember(nodeId))
