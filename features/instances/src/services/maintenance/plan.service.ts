import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { place } from '@cloudhatch/scheduler'
import { instances } from '../../db/instances.schema'
import { rootDisk } from '../instances/quota.service'
import { nodeUsage } from '../node-usage.service'
import { candidates } from '../placement.service'

/** What keeps an instance on its node, in words (`volume vol-… is attached`). Features with such things push one in. */
export type MoveBlocker = (nodeId: string) => Promise<{ instanceId: string; reason: string }[]>
export const moveBlockers: MoveBlocker[] = []

/**
 * Where each instance on `nodeId` would go if the node were emptied: the node the scheduler picks among the
 * others, counting the moves before it, or null with the reason it can't move.
 */
export async function planEvacuation(nodeId: string) {
  const blocked = new Map((await Promise.all(moveBlockers.map((b) => b(nodeId)))).flat().map((b) => [b.instanceId, b.reason]))
  const here = await db
    .select()
    .from(instances)
    .where(and(eq(instances.nodeId, nodeId), ne(instances.state, 'terminated')))
    .orderBy(instances.createdAt)
  const used = await nodeUsage()
  const nodes = (await candidates(used)).filter((n) => n.id !== nodeId)
  return here.map((instance) => {
    const type = findInstanceType(instance.instanceType)!
    const move = { instanceId: instance.id, projectId: instance.projectId, name: instance.name, state: instance.state }
    const reason = blocked.get(instance.id)
    if (reason) return { ...move, to: null, reason }
    const demand = { cpus: type.cpus, memoryMb: type.memoryMb, diskGb: rootDisk(instance), vm: instance.kind === 'vm' }
    const to = place(demand, nodes)
    if (!to) return { ...move, to: null, reason: 'No other node has room' }
    // The next move sees this one's room taken.
    to.free = {
      cpus: to.free.cpus - demand.cpus,
      memoryMb: to.free.memoryMb - demand.memoryMb,
      diskGb: to.free.diskGb === undefined ? undefined : to.free.diskGb - demand.diskGb,
    }
    return { ...move, to: to.id, reason: null }
  })
}
