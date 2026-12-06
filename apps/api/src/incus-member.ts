import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { heartbeatListeners, joinIncusCluster } from '@cloudhatch/feature-nodes'
import { overlayAddress } from '@cloudhatch/feature-overlay'

type Deps = { address?: (nodeId: string) => Promise<string | undefined>; join?: (nodeId: string, address: string) => Promise<void> }

/**
 * On a node's heartbeat: once its Incus is installed and the overlay has given it an address, make its
 * Incus a member of the cluster on that address (plan, Decisions). A failed try is logged and the next
 * heartbeat tries again.
 */
export async function ensureIncusMember(nodeId: string, { address = overlayAddress, join = joinIncusCluster }: Deps = {}) {
  const [node] = await db.select({ incus: nodes.incus }).from(nodes).where(eq(nodes.id, nodeId))
  if (node?.incus !== 'installed') return
  const overlay = await address(nodeId)
  if (overlay) await join(nodeId, overlay)
}

heartbeatListeners.push((nodeId) => ensureIncusMember(nodeId))
