import { and, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { type Demand, place } from '@cloudhatch/scheduler'
import { instances } from '../db/instances.schema'

/**
 * The node to run an instance on, from what each node reported less the instances already placed there.
 * `onNode` limits it to one node (a project's own image lives on the node it was made on).
 */
export async function chooseNode(id: string, demand: Demand, onNode?: string) {
  const placed = await db
    .select({ nodeId: instances.nodeId, instanceType: instances.instanceType })
    .from(instances)
    .where(and(isNotNull(instances.nodeId), ne(instances.state, 'terminated'), ne(instances.id, id)))
  const candidates = (await db.select().from(nodes))
    .filter((node) => !onNode || node.id === onNode)
    .map((node) => {
      const here = placed.filter((i) => i.nodeId === node.id).map((i) => findInstanceType(i.instanceType)!)
      return {
        ...node,
        free: {
          cpus: (node.cpus ?? 0) - here.reduce((sum, t) => sum + t.cpus, 0),
          memoryMb: (node.memoryMb ?? 0) - here.reduce((sum, t) => sum + t.memoryMb, 0),
        },
      }
    })
  return place(demand, candidates)?.id
}
