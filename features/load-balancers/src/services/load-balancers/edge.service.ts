import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { callAgent } from '@cloudhatch/feature-nodes'
import { HAPROXY_PATH } from '@cloudhatch/protocol/haproxy'
import type { ApplyHaproxy } from './load-balancer-jobs.service'

/**
 * Sends the HAProxy config to every ready edge node's agent, or to every ready node when none has the
 * `edge` role (a one-node install). Throws when there is none, or when a node refuses it, so the job retries.
 * ponytail: a node that was offline keeps its old config until the next change; reapply on reconnect once
 * that matters.
 */
export const haproxyOnEdgeNodes: ApplyHaproxy = async (files) => {
  const ready = await db.select().from(nodes).where(eq(nodes.status, 'ready'))
  const edges = ready.some((n) => n.roles.includes('edge')) ? ready.filter((n) => n.roles.includes('edge')) : ready
  if (!edges.length) throw new Error('No node is ready to run the load balancers.')
  for (const node of edges) {
    const { status, body } = await callAgent(node.id, 'PUT', HAPROXY_PATH, files)
    if (status !== 200) throw new Error(`Node ${node.name} refused the HAProxy config: ${(body as { error?: string } | null)?.error ?? status}`)
  }
}
