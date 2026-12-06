import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { revokeNodeCertificates } from '@cloudhatch/feature-pki'
import { disconnect } from './agents.service'

/**
 * What still keeps a node in the cluster, by the features that put it there: each returns why, such as
 * "2 instances run on it", or undefined. features/instances, volumes and managed services push theirs.
 */
export const removalChecks: ((nodeId: string) => Promise<string | undefined>)[] = []

/**
 * Takes node `nodeId` out of the cluster: refused while a check says something is still on it. Its
 * certificates are revoked and its secret cleared, so it can neither connect nor renew, and its connection
 * is closed. The row stays, `removed`, as the record its old instances point at.
 */
export async function removeNode(nodeId: string) {
  const reasons = (await Promise.all(removalChecks.map((check) => check(nodeId)))).filter((r): r is string => Boolean(r))
  if (reasons.length) return { refused: `The node can't be removed yet: ${reasons.join('; ')}.` }
  const [node] = await db.update(nodes).set({ status: 'removed', secretHash: null }).where(eq(nodes.id, nodeId)).returning({ id: nodes.id })
  if (!node) return undefined
  await revokeNodeCertificates(nodeId)
  disconnect(nodeId, 'This node was removed from the cluster.')
  return { removed: nodeId }
}
