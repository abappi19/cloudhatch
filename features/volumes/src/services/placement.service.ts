import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { findInstance } from '@cloudhatch/feature-instances'
import { place } from '@cloudhatch/scheduler'

/** The instance a volume attaches to, which must be placed on a node already. */
export async function placedInstance(projectId: string, instanceId: string) {
  const instance = await findInstance(projectId, instanceId)
  if (!instance || instance.state === 'terminated') throw status(404, 'Instance not found')
  if (!instance.nodeId) throw status(409, `Instance ${instanceId} isn't on a node yet`)
  return { ...instance, nodeId: instance.nodeId }
}

/**
 * The node a new volume goes on: its instance's, when it is made for one, else one the scheduler picks among
 * the compute nodes that run VMs, since block volumes attach to VMs.
 * ponytail: nodes don't report free disk yet, so the scheduler weighs by memory; weigh by disk once they do.
 */
export async function volumeNode(projectId: string, sizeGib: number, instanceId?: string) {
  if (instanceId) return (await placedInstance(projectId, instanceId)).nodeId
  const candidates = (await db.select().from(nodes)).map((node) => ({ ...node, free: { cpus: node.cpus ?? 0, memoryMb: node.memoryMb ?? 0 } }))
  const node = place({ cpus: 0, memoryMb: 0, diskGb: sizeGib, vm: true }, candidates)
  if (!node) throw status(409, 'No node can hold the volume')
  return node.id
}
