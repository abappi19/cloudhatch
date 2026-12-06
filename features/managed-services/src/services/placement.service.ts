import { and, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { nodeUsage, type NodeLoad } from '@cloudhatch/feature-instances'
import { sizes, type Size } from '@cloudhatch/managed'
import { place } from '@cloudhatch/scheduler'
import { managedServices } from '../db/managed-services.schema'

/** What managed services take from each node, for the scheduler's count (pushed into `nodeUsageSources`). */
export const managedNodeUsage = async (): Promise<NodeLoad[]> =>
  (
    await db
      .select({ nodeId: managedServices.nodeId, size: managedServices.size, storageGb: managedServices.storageGb })
      .from(managedServices)
      .where(and(isNotNull(managedServices.nodeId), ne(managedServices.status, 'deleted')))
  ).map((s) => ({ nodeId: s.nodeId!, ...sizes[s.size as Size], diskGb: s.storageGb }))

/** The node to run a service of `size` on, from what each node reported less everything already placed there. */
export async function chooseNode(size: Size, storageGb: number) {
  const used = await nodeUsage()
  const candidates = (await db.select().from(nodes)).map((node) => {
    const here = used.get(node.id)
    return { ...node, free: { cpus: (node.cpus ?? 0) - (here?.cpus ?? 0), memoryMb: (node.memoryMb ?? 0) - (here?.memoryMb ?? 0) } }
  })
  return place({ ...sizes[size], diskGb: storageGb, vm: false }, candidates)?.id
}
