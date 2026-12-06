import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { type Demand, place } from '@cloudhatch/scheduler'
import { type NodeLoad, nodeUsage } from './node-usage.service'

type Used = Map<string, Omit<NodeLoad, 'nodeId'>>

/**
 * Every node as the scheduler sees it: what it reported, less what `used` says is placed on it.
 *
 * ponytail: disk counts what's provisioned, so thin pools are never overcommitted; weigh `diskFreeGb` too
 * if nodes fill up on paper long before they do on disk.
 */
export async function candidates(used: Used) {
  return (await db.select().from(nodes)).map((node) => {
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
}

/** The node to run an instance on, from what each node reported less everything already placed there. */
export const chooseNode = async (demand: Demand) => place(demand, await candidates(await nodeUsage()))?.id
