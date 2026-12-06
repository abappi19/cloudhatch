import { and, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { instances } from '../db/instances.schema'

/** What something placed on a node takes from it. */
export type NodeLoad = { nodeId: string; cpus: number; memoryMb: number; diskGb: number }

/** Everything placed on nodes, by source. Instances are here; features that place their own (managed services) push theirs. */
export const nodeUsageSources: (() => Promise<NodeLoad[]>)[] = [
  async () =>
    (
      await db
        .select({ nodeId: instances.nodeId, instanceType: instances.instanceType })
        .from(instances)
        .where(and(isNotNull(instances.nodeId), ne(instances.state, 'terminated')))
    ).map(({ nodeId, instanceType }) => {
      const type = findInstanceType(instanceType)!
      return { nodeId: nodeId!, cpus: type.cpus, memoryMb: type.memoryMb, diskGb: type.diskGb }
    }),
]

/** The CPUs, memory and disk every source has placed on each node, by node ID. */
export async function nodeUsage() {
  const used = new Map<string, Omit<NodeLoad, 'nodeId'>>()
  for (const source of nodeUsageSources)
    for (const { nodeId, cpus, memoryMb, diskGb } of await source()) {
      const sum = used.get(nodeId) ?? { cpus: 0, memoryMb: 0, diskGb: 0 }
      used.set(nodeId, { cpus: sum.cpus + cpus, memoryMb: sum.memoryMb + memoryMb, diskGb: sum.diskGb + diskGb })
    }
  return used
}
