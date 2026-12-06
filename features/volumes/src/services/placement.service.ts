import { isNotNull } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { findInstance, nodeUsage, nodeUsageSources } from '@cloudhatch/feature-instances'
import { place } from '@cloudhatch/scheduler'
import { volumes } from '../db/volumes.schema'

// Volumes take disk on their node, so the scheduler counts them for instances and for other volumes.
nodeUsageSources.push(async () =>
  (await db.select({ nodeId: volumes.nodeId, sizeGib: volumes.sizeGib }).from(volumes).where(isNotNull(volumes.nodeId))).map((v) => ({
    nodeId: v.nodeId!,
    cpus: 0,
    memoryMb: 0,
    diskGb: v.sizeGib,
  })),
)

/** The instance a volume attaches to, which must be placed on a node already. */
export async function placedInstance(projectId: string, instanceId: string) {
  const instance = await findInstance(projectId, instanceId)
  if (!instance || instance.state === 'terminated') throw status(404, 'Instance not found')
  if (!instance.nodeId) throw status(409, `Instance ${instanceId} isn't on a node yet`)
  return { ...instance, nodeId: instance.nodeId }
}

/**
 * The node a new volume goes on: its instance's, when it is made for one, else one the scheduler picks among
 * the compute nodes (only those that run VMs, for a block volume, which attaches to VMs), from what each has left after everything
 * already placed on it.
 */
export async function volumeNode(projectId: string, sizeGib: number, instanceId?: string, format: 'block' | 'filesystem' = 'block') {
  if (instanceId) return (await placedInstance(projectId, instanceId)).nodeId
  const used = await nodeUsage()
  const candidates = (await db.select().from(nodes)).map((node) => {
    const here = used.get(node.id) ?? { cpus: 0, memoryMb: 0, diskGb: 0 }
    return {
      ...node,
      free: {
        cpus: (node.cpus ?? 0) - here.cpus,
        memoryMb: (node.memoryMb ?? 0) - here.memoryMb,
        diskGb: node.diskGb === null ? undefined : node.diskGb - here.diskGb,
      },
    }
  })
  const node = place({ cpus: 0, memoryMb: 0, diskGb: sizeGib, vm: format === 'block' }, candidates)
  if (!node) throw status(409, 'No node has room for the volume')
  return node.id
}
