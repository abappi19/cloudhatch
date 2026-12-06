import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { INCUS_INIT_PATH, type IncusInit } from '@cloudhatch/protocol/incus-init'
import { callAgent, incusFor, memberConnected } from './agents.service'

/** How a node's Incus joins the Incus cluster: it starts the cluster, or joins with this Incus token. */
export type IncusJoin = { bootstrap: true } | { token: string }

/**
 * How node `nodeId` joins the Incus cluster. The first node whose Incus is set up starts it; every later
 * one gets a join token from the cluster, through a connected member. Throws while members exist but none
 * is connected, since starting a second cluster would split the nodes; the next heartbeat tries again.
 */
export async function incusJoinFor(nodeId: string): Promise<IncusJoin> {
  if (memberConnected(nodeId)) return { token: await incusFor().cluster.joinToken(nodeId) }
  const [member] = await db
    .select({ id: nodes.id })
    .from(nodes)
    .where(and(eq(nodes.incus, 'ready'), ne(nodes.id, nodeId)))
    .limit(1)
  if (member) throw new Error('No Incus cluster member is online to add this node through.')
  return { bootstrap: true }
}

// ponytail: one try at a time per node, in this process; a second control plane would need a lock in the database.
const joining = new Set<string>()

/**
 * Makes node `nodeId`'s Incus a cluster member listening on `address` (its overlay address), through its
 * agent. Does nothing while a try for the node is under way. Throws with Incus's answer when it fails.
 */
export async function joinIncusCluster(nodeId: string, address: string) {
  if (joining.has(nodeId)) return
  joining.add(nodeId)
  try {
    const init: IncusInit = { name: nodeId, address, ...(await incusJoinFor(nodeId)) }
    const answer = await callAgent(nodeId, 'POST', INCUS_INIT_PATH, init)
    if (answer.status !== 200) throw new Error((answer.body as { error?: string }).error ?? `Setting up Incus on ${nodeId} failed: ${answer.status}`)
  } finally {
    joining.delete(nodeId)
  }
}
