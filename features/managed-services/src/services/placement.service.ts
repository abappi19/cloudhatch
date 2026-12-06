import { and, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { sizes, type Size } from '@cloudhatch/managed'
import { place } from '@cloudhatch/scheduler'
import { managedServices } from '../db/managed-services.schema'

/**
 * The node to run a service of `size` on, from what each node reported less the services already there.
 *
 * ponytail: instances on the node aren't subtracted; share one usage count with features/instances when
 * nodes run both.
 */
export async function chooseNode(size: Size, storageGb: number) {
  const placed = await db
    .select({ nodeId: managedServices.nodeId, size: managedServices.size })
    .from(managedServices)
    .where(and(isNotNull(managedServices.nodeId), ne(managedServices.status, 'deleted')))
  const candidates = (await db.select().from(nodes)).map((node) => {
    const here = placed.filter((s) => s.nodeId === node.id).map((s) => sizes[s.size as Size])
    return {
      ...node,
      free: {
        cpus: (node.cpus ?? 0) - here.reduce((sum, s) => sum + s.cpus, 0),
        memoryMb: (node.memoryMb ?? 0) - here.reduce((sum, s) => sum + s.memoryMb, 0),
      },
    }
  })
  return place({ ...sizes[size], diskGb: storageGb, vm: false }, candidates)?.id
}
