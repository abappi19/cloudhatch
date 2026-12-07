import { and, count, desc, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { type InstanceState, instances } from '../../db/instances.schema'

export type Instance = typeof instances.$inferSelect

export const listInstances = (projectId: string) => db.select().from(instances).where(eq(instances.projectId, projectId)).orderBy(desc(instances.createdAt))

export const findInstance = (projectId: string, id: string) =>
  db
    .select()
    .from(instances)
    .where(and(eq(instances.projectId, projectId), eq(instances.id, id)))
    .get()

export const getInstance = (id: string) => db.select().from(instances).where(eq(instances.id, id)).get()

export const setInstance = (id: string, change: Partial<Pick<Instance, 'state' | 'nodeId' | 'instanceType' | 'rootDiskGb'>>) =>
  db.update(instances).set(change).where(eq(instances.id, id))

/** Moves the instance to `state` only from one of `from`; false when it was in another state (or isn't there). */
export async function moveInstance(projectId: string, id: string, from: readonly InstanceState[], state: InstanceState) {
  const instance = await findInstance(projectId, id)
  if (!instance || !from.includes(instance.state)) return false
  await setInstance(id, { state })
  return true
}

/** Why node `nodeId` can't be removed: the instances still on it, in words, or undefined when there are none. */
export async function instancesOnNode(nodeId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(instances)
    .where(and(eq(instances.nodeId, nodeId), ne(instances.state, 'terminated')))
  const n = row?.n ?? 0
  return n ? `${n} instance${n === 1 ? ' runs' : 's run'} on this node` : undefined
}
